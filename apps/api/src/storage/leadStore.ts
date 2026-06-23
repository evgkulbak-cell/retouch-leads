import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { AnnouncementDelivery, Lead, LeadFilters, LeadStatus, RawLead } from "../types.js";
import { createDedupeKey, createLeadId } from "../core/dedupe.js";
import { scoreLead } from "../core/scoring.js";

export interface UpsertRawResult {
  items: Lead[];
  createdItems: Lead[];
  updatedItems: Lead[];
  created: number;
  updated: number;
}

type UpsertOneResult = {
  lead: Lead;
  created: boolean;
};

export class LeadStore {
  private readonly leads = new Map<string, Lead>();
  private readonly dedupeIndex = new Map<string, string>();
  private readonly externalIndex = new Map<string, string>();

  constructor(
    private readonly filePath?: string,
    private readonly options: { saveChangedOnLoad?: boolean } = {}
  ) {
    this.load({ saveChanged: options.saveChangedOnLoad ?? true });
  }

  upsertRaw(rawLeads: RawLead[]): Lead[] {
    const leads = rawLeads.map((raw) => this.upsertOne(raw).lead);
    if (leads.length > 0) {
      this.save();
    }
    return leads;
  }

  upsertRawDetailed(rawLeads: RawLead[]): UpsertRawResult {
    const results = rawLeads.map((raw) => this.upsertOne(raw));
    const items = results.map((result) => result.lead);
    const createdItems = results.filter((result) => result.created).map((result) => result.lead);
    const updatedItems = results.filter((result) => !result.created).map((result) => result.lead);

    if (items.length > 0) {
      this.save();
    }

    return {
      items,
      createdItems,
      updatedItems,
      created: createdItems.length,
      updated: updatedItems.length
    };
  }

  list(filters: LeadFilters = {}): Lead[] {
    const search = filters.search?.trim().toLowerCase();
    const nowMs = Date.now();

    return [...this.leads.values()]
      .filter((lead) => !filters.status || lead.status === filters.status)
      .filter((lead) => !filters.sourceId || lead.sourceId === filters.sourceId)
      .filter((lead) => !filters.language || lead.language === filters.language)
      .filter((lead) => filters.minScore === undefined || lead.score >= filters.minScore)
      .filter((lead) => !filters.tag || lead.tags.includes(filters.tag))
      .filter((lead) => !filters.unannounced || (!lead.announcedAt && !this.isAnnouncementReservationActive(lead, nowMs)))
      .filter((lead) => {
        if (!search) {
          return true;
        }

        return (
          lead.title.toLowerCase().includes(search) ||
          lead.body.toLowerCase().includes(search) ||
          lead.tags.some((tag) => tag.includes(search))
        );
      })
      .sort((a, b) => b.score - a.score || Date.parse(b.postedAt) - Date.parse(a.postedAt));
  }

  reserveForAnnouncement(
    filters: LeadFilters = {},
    options: {
      ttlMs: number;
      nowMs?: number;
      predicate?: (lead: Lead) => boolean;
    }
  ): Lead[] {
    const nowMs = options.nowMs ?? Date.now();
    const reservedUntil = new Date(nowMs + Math.max(options.ttlMs, 1_000)).toISOString();
    const updatedAt = new Date(nowMs).toISOString();
    const items = this.list({ ...filters, unannounced: true }).filter((lead) => options.predicate?.(lead) ?? true);
    const reservedItems = items.map((lead) => {
      const updated: Lead = {
        ...lead,
        announcementReservedUntil: reservedUntil,
        updatedAt
      };
      this.leads.set(lead.id, updated);
      return updated;
    });

    if (reservedItems.length > 0) {
      this.save();
    }

    return reservedItems;
  }

  get(id: string): Lead | undefined {
    return this.leads.get(id);
  }

  claim(id: string, studentName: string): Lead | undefined {
    const lead = this.leads.get(id);
    if (!lead) {
      return undefined;
    }

    const updated: Lead = {
      ...lead,
      status: "claimed",
      claimedBy: studentName.trim() || "Ученик курса",
      claimedAt: new Date().toISOString(),
      announcementReservedUntil: undefined,
      updatedAt: new Date().toISOString()
    };
    this.leads.set(id, updated);
    this.save();
    return updated;
  }

  updateStatus(id: string, status: LeadStatus): Lead | undefined {
    const lead = this.leads.get(id);
    if (!lead) {
      return undefined;
    }

    const updated: Lead = {
      ...lead,
      status,
      announcementReservedUntil: undefined,
      updatedAt: new Date().toISOString()
    };
    this.leads.set(id, updated);
    this.save();
    return updated;
  }

  recordAnnouncementDelivery(id: string, delivery: AnnouncementDelivery): Lead | undefined {
    this.reloadFromDisk();
    const lead = this.leads.get(id);
    if (!lead) {
      return undefined;
    }

    const updated: Lead = {
      ...lead,
      announcementDeliveries: this.mergeAnnouncementDeliveries(lead.announcementDeliveries, [delivery]),
      updatedAt: new Date().toISOString()
    };
    this.leads.set(id, updated);
    this.save();
    return updated;
  }

  markAnnounced(id: string, deliveries: AnnouncementDelivery[] = []): Lead | undefined {
    this.reloadFromDisk();
    const lead = this.leads.get(id);
    if (!lead) {
      return undefined;
    }

    const now = new Date().toISOString();
    const updated: Lead = {
      ...lead,
      announcedAt: lead.announcedAt ?? now,
      announcementDeliveries: this.mergeAnnouncementDeliveries(lead.announcementDeliveries, deliveries),
      announcementReservedUntil: undefined,
      updatedAt: now
    };
    this.leads.set(id, updated);
    this.save();
    return updated;
  }

  countBySource(sourceId: string): number {
    return [...this.leads.values()].filter((lead) => lead.sourceId === sourceId).length;
  }

  count(): number {
    return this.leads.size;
  }

  lastLeadAtBySource(sourceId: string): string | undefined {
    return [...this.leads.values()]
      .filter((lead) => lead.sourceId === sourceId)
      .map((lead) => lead.postedAt)
      .sort()
      .at(-1);
  }

  lastQualifiedLeadAtBySource(sourceId: string, minScore: number, predicate?: (lead: Lead) => boolean): string | undefined {
    return [...this.leads.values()]
      .filter((lead) => lead.sourceId === sourceId && lead.score >= minScore && (predicate?.(lead) ?? true))
      .map((lead) => lead.postedAt)
      .sort()
      .at(-1);
  }

  private upsertOne(raw: RawLead): UpsertOneResult {
    const now = new Date().toISOString();
    const dedupeKey = createDedupeKey(raw);
    const externalKey = this.createExternalKey(raw);
    const existingByDedupe = this.dedupeIndex.get(dedupeKey);
    const existingByExternal = this.externalIndex.get(externalKey);

    if (existingByExternal && existingByDedupe && existingByExternal !== existingByDedupe) {
      const stale = this.leads.get(existingByExternal);
      if (stale) {
        this.leads.delete(stale.id);
        this.dedupeIndex.delete(stale.dedupeKey);
      }
      this.externalIndex.delete(externalKey);
    }

    const existingId = existingByDedupe ?? existingByExternal;
    const existing = existingId ? this.leads.get(existingId) : undefined;
    const score = scoreLead(raw);

    if (existing) {
      const replaceContent = this.shouldReplaceContent(existing, raw);
      const updated: Lead = {
        ...(replaceContent ? { ...existing, ...raw } : existing),
        dedupeKey,
        normalizedText: replaceContent ? score.normalizedText : existing.normalizedText,
        language: replaceContent ? score.language : existing.language,
        score: replaceContent ? score.score : existing.score,
        scoreReasons: replaceContent ? score.reasons : existing.scoreReasons,
        tags: replaceContent ? score.tags : existing.tags,
        fetchedAt: raw.fetchedAt ?? now,
        updatedAt: now
      };
      this.leads.set(existing.id, updated);
      this.dedupeIndex.delete(existing.dedupeKey);
      this.dedupeIndex.set(dedupeKey, existing.id);
      this.externalIndex.set(externalKey, existing.id);
      return { lead: updated, created: false };
    }

    const id = createLeadId(dedupeKey);
    const lead: Lead = {
      ...raw,
      id,
      dedupeKey,
      normalizedText: score.normalizedText,
      language: score.language,
      status: "new",
      score: score.score,
      scoreReasons: score.reasons,
      tags: score.tags,
      fetchedAt: raw.fetchedAt ?? now,
      createdAt: now,
      updatedAt: now
    };

    this.dedupeIndex.set(dedupeKey, id);
    this.externalIndex.set(externalKey, id);
    this.leads.set(id, lead);
    return { lead, created: true };
  }

  private load(options: { saveChanged?: boolean } = {}) {
    if (!this.filePath || !existsSync(this.filePath)) {
      return;
    }

    const parsed = JSON.parse(readFileSync(this.filePath, "utf8")) as { leads?: Lead[] };
    let changed = false;
    let loadedCount = 0;

    for (const lead of parsed.leads ?? []) {
      if (!lead.id) {
        continue;
      }

      const dedupeKey = createDedupeKey(lead);
      const score = scoreLead(lead);
      const rescored: Lead = {
        ...lead,
        dedupeKey,
        normalizedText: score.normalizedText,
        language: score.language,
        score: score.score,
        scoreReasons: score.reasons,
        tags: score.tags
      };

      changed ||=
        lead.score !== rescored.score ||
        lead.normalizedText !== rescored.normalizedText ||
        lead.dedupeKey !== rescored.dedupeKey;

      const existingId = this.dedupeIndex.get(rescored.dedupeKey);
      const existing = existingId ? this.leads.get(existingId) : undefined;

      if (existing) {
        const merged = this.mergePersistedDuplicate(existing, rescored);
        this.leads.set(existing.id, merged);
        this.externalIndex.set(this.createExternalKey(existing), existing.id);
        this.externalIndex.set(this.createExternalKey(rescored), existing.id);
        changed = true;
        loadedCount += 1;
        continue;
      }

      this.leads.set(rescored.id, rescored);
      this.dedupeIndex.set(rescored.dedupeKey, rescored.id);
      this.externalIndex.set(this.createExternalKey(rescored), rescored.id);
      loadedCount += 1;
    }

    if (loadedCount !== (parsed.leads ?? []).length) {
      changed = true;
    }

    if (changed && options.saveChanged !== false) {
      this.save();
    }
  }

  private reloadFromDisk() {
    if (!this.filePath || !existsSync(this.filePath)) {
      return;
    }

    this.leads.clear();
    this.dedupeIndex.clear();
    this.externalIndex.clear();
    this.load({ saveChanged: false });
  }

  private save() {
    if (!this.filePath) {
      return;
    }

    this.mergePersistedStateBeforeSave();
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    writeFileSync(tmpPath, JSON.stringify({ version: 1, leads: [...this.leads.values()] }, null, 2));
    renameSync(tmpPath, this.filePath);
  }

  private createExternalKey(raw: Pick<RawLead, "sourceId" | "externalId">): string {
    return `${raw.sourceId}:${raw.externalId}`;
  }

  private shouldReplaceContent(existing: Lead, raw: RawLead): boolean {
    if (existing.sourceId === raw.sourceId) {
      return true;
    }

    if (existing.sourceId === "telegram-public-watchlist" && raw.sourceId !== "telegram-public-watchlist") {
      return true;
    }

    if (raw.sourceId === "telegram-public-watchlist" && existing.sourceId !== "telegram-public-watchlist") {
      return false;
    }

    return true;
  }

  private isAnnouncementReservationActive(lead: Lead, nowMs: number): boolean {
    if (!lead.announcementReservedUntil) {
      return false;
    }

    const reservedUntil = Date.parse(lead.announcementReservedUntil);
    return Number.isFinite(reservedUntil) && reservedUntil > nowMs;
  }

  private mergePersistedDuplicate(existing: Lead, incoming: Lead): Lead {
    const replaceContent = this.shouldReplaceContent(existing, incoming);
    const base = replaceContent ? { ...existing, ...incoming, id: existing.id } : existing;
    const status = this.mergeStatus(existing.status, incoming.status);
    const claimedAt = this.earlierDate(existing.claimedAt, incoming.claimedAt);
    const announcedAt = this.earlierDate(existing.announcedAt, incoming.announcedAt);
    const announcementReservedUntil = this.laterDate(
      existing.announcementReservedUntil,
      incoming.announcementReservedUntil
    );
    const announcementDeliveries = this.mergeAnnouncementDeliveries(
      existing.announcementDeliveries,
      incoming.announcementDeliveries
    );

    return {
      ...base,
      status,
      claimedBy: existing.claimedBy ?? incoming.claimedBy,
      claimedAt,
      announcedAt,
      announcementDeliveries,
      announcementReservedUntil,
      createdAt: this.earlierDate(existing.createdAt, incoming.createdAt) ?? base.createdAt,
      updatedAt: this.laterDate(existing.updatedAt, incoming.updatedAt) ?? base.updatedAt
    };
  }

  private mergePersistedStateBeforeSave() {
    if (!this.filePath || !existsSync(this.filePath)) {
      return;
    }

    let parsed: { leads?: Lead[] };

    try {
      parsed = JSON.parse(readFileSync(this.filePath, "utf8")) as { leads?: Lead[] };
    } catch {
      return;
    }

    for (const lead of parsed.leads ?? []) {
      if (!lead.id) {
        continue;
      }

      const dedupeKey = createDedupeKey(lead);
      const score = scoreLead(lead);
      const persisted: Lead = {
        ...lead,
        dedupeKey,
        normalizedText: score.normalizedText,
        language: score.language,
        score: score.score,
        scoreReasons: score.reasons,
        tags: score.tags
      };
      const existingId =
        (this.leads.has(persisted.id) ? persisted.id : undefined) ??
        this.dedupeIndex.get(persisted.dedupeKey) ??
        this.externalIndex.get(this.createExternalKey(persisted));
      const existing = existingId ? this.leads.get(existingId) : undefined;

      if (existing) {
        const merged = this.mergeLeadState(existing, persisted);
        this.leads.set(existing.id, merged);
        this.dedupeIndex.set(merged.dedupeKey, merged.id);
        this.externalIndex.set(this.createExternalKey(merged), merged.id);
        continue;
      }

      this.leads.set(persisted.id, persisted);
      this.dedupeIndex.set(persisted.dedupeKey, persisted.id);
      this.externalIndex.set(this.createExternalKey(persisted), persisted.id);
    }
  }

  private mergeLeadState(current: Lead, persisted: Lead): Lead {
    return {
      ...current,
      status: this.mergeStatus(current.status, persisted.status),
      claimedBy: current.claimedBy ?? persisted.claimedBy,
      claimedAt: this.earlierDate(current.claimedAt, persisted.claimedAt),
      announcedAt: this.earlierDate(current.announcedAt, persisted.announcedAt),
      announcementDeliveries: this.mergeAnnouncementDeliveries(
        current.announcementDeliveries,
        persisted.announcementDeliveries
      ),
      announcementReservedUntil: this.laterDate(
        current.announcementReservedUntil,
        persisted.announcementReservedUntil
      ),
      createdAt: this.earlierDate(current.createdAt, persisted.createdAt) ?? current.createdAt,
      updatedAt: this.laterDate(current.updatedAt, persisted.updatedAt) ?? current.updatedAt
    };
  }

  private mergeStatus(left: LeadStatus, right: LeadStatus): LeadStatus {
    const priority: Record<LeadStatus, number> = {
      new: 0,
      triaged: 1,
      archived: 2,
      rejected: 3,
      claimed: 4
    };

    return priority[right] > priority[left] ? right : left;
  }

  private earlierDate(left?: string, right?: string): string | undefined {
    if (!left) {
      return right;
    }

    if (!right) {
      return left;
    }

    return Date.parse(right) < Date.parse(left) ? right : left;
  }

  private mergeAnnouncementDeliveries(
    ...deliveryLists: Array<AnnouncementDelivery[] | undefined>
  ): AnnouncementDelivery[] | undefined {
    const deliveries = deliveryLists.flatMap((items) => items ?? []);

    if (deliveries.length === 0) {
      return undefined;
    }

    const byDestination = new Map<string, AnnouncementDelivery>();

    for (const delivery of deliveries) {
      const key = `${delivery.channel}:${delivery.destinationKey}`;
      const existing = byDestination.get(key);

      if (!existing) {
        byDestination.set(key, delivery);
        continue;
      }

      const existingTime = Date.parse(existing.deliveredAt);
      const incomingTime = Date.parse(delivery.deliveredAt);
      const keepExisting =
        Number.isFinite(existingTime) &&
        (!Number.isFinite(incomingTime) || existingTime <= incomingTime);

      byDestination.set(key, {
        ...(keepExisting ? existing : delivery),
        messageId: existing.messageId ?? delivery.messageId
      });
    }

    return [...byDestination.values()].sort((left, right) => left.deliveredAt.localeCompare(right.deliveredAt));
  }

  private laterDate(left?: string, right?: string): string | undefined {
    if (!left) {
      return right;
    }

    if (!right) {
      return left;
    }

    return Date.parse(right) > Date.parse(left) ? right : left;
  }
}
