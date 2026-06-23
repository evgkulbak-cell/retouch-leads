import {
  Archive,
  Check,
  ChevronRight,
  Clock3,
  ExternalLink,
  Filter,
  Globe2,
  Languages,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { claimLead, collectDemo, fetchLeads, fetchSources, updateLeadStatus } from "./lib/api";
import type { Lead, LeadFilters, LeadStatus, SourceSummary } from "./lib/types";

const statusLabels: Record<LeadStatus, string> = {
  new: "Новая",
  triaged: "Разобрана",
  claimed: "Забрана",
  rejected: "Отклонена",
  archived: "Архив"
};

const statusOptions: Array<{ value: "all" | LeadStatus; label: string }> = [
  { value: "all", label: "Все" },
  { value: "new", label: "Новые" },
  { value: "triaged", label: "Разобраны" },
  { value: "claimed", label: "Забраны" },
  { value: "rejected", label: "Отклонены" }
];

const languageOptions = [
  { value: "all", label: "Все" },
  { value: "ru", label: "RU" },
  { value: "en", label: "EN" },
  { value: "mixed", label: "Mix" }
] as const;

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function sourceTitle(sources: SourceSummary[], sourceId: string): string {
  return sources.find((source) => source.id === sourceId)?.title ?? sourceId;
}

function sourceRunTitle(source: SourceSummary): string {
  if (source.run.status === "never") {
    return "Источник еще не проверялся в текущем запуске";
  }

  if (source.run.status === "error") {
    return source.run.lastError ? `Ошибка: ${source.run.lastError}` : "Последний сбор завершился ошибкой";
  }

  const collected = source.run.lastCollected ?? 0;
  const imported = source.run.lastImported ?? 0;
  const updated = source.run.lastUpdated ?? 0;
  const duration = source.run.lastDurationMs ? ` за ${Math.round(source.run.lastDurationMs / 1000)}с` : "";
  return `Последний сбор: ${collected} собрано, ${imported} новых, ${updated} обновлено${duration}`;
}

function replyAngle(lead: Lead): string {
  if (lead.tags.includes("ecommerce")) {
    return "Показать аккуратный пайплайн: чистка фона, цвет, единый каталог, тест на 2-3 фото.";
  }

  if (lead.tags.includes("portrait")) {
    return "Сделать акцент на естественной коже, сохранении фактуры и примерах до/после.";
  }

  if (lead.tags.includes("urgent")) {
    return "Короткий отклик: свободное окно, срок, 1 релевантный пример, быстрый тест.";
  }

  return "Уточнить объем, референсы, срок и формат исходников; приложить 1-2 близких кейса.";
}

export function App() {
  const [filters, setFilters] = useState<LeadFilters>({
    search: "",
    status: "all",
    language: "all",
    sourceId: "all",
    minScore: 35
  });
  const [leads, setLeads] = useState<Lead[]>([]);
  const [sources, setSources] = useState<SourceSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | undefined>();

  const selectedLead = useMemo(
    () => leads.find((lead) => lead.id === selectedId) ?? leads[0],
    [leads, selectedId]
  );

  const stats = useMemo(() => {
    const newCount = leads.filter((lead) => lead.status === "new").length;
    const hotCount = leads.filter((lead) => lead.score >= 70).length;
    const claimedCount = leads.filter((lead) => lead.status === "claimed").length;

    return { newCount, hotCount, claimedCount };
  }, [leads]);

  async function loadData(nextFilters = filters) {
    setIsLoading(true);
    setError(undefined);

    try {
      const [nextLeads, nextSources] = await Promise.all([fetchLeads(nextFilters), fetchSources()]);
      setLeads(nextLeads);
      setSources(nextSources);
      setSelectedId((current) => current ?? nextLeads[0]?.id);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Не удалось загрузить данные");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadData(filters);
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void loadData(filters);
    }, 180);

    return () => window.clearTimeout(handle);
  }, [filters]);

  async function refreshDemo() {
    setIsLoading(true);
    setError(undefined);

    try {
      await collectDemo();
      await loadData(filters);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Не удалось обновить демо");
      setIsLoading(false);
    }
  }

  async function claimSelected() {
    if (!selectedLead) {
      return;
    }

    const updated = await claimLead(selectedLead.id, "Ученик курса");
    setLeads((items) => items.map((item) => (item.id === updated.id ? updated : item)));
  }

  async function setSelectedStatus(status: LeadStatus) {
    if (!selectedLead) {
      return;
    }

    const updated = await updateLeadStatus(selectedLead.id, status);
    setLeads((items) => items.map((item) => (item.id === updated.id ? updated : item)));
  }

  return (
    <main className="app-shell">
      <aside className="sidebar" aria-label="Фильтры">
        <div className="brand">
          <div className="brand-mark">R</div>
          <div>
            <strong>Заявки для ретушеров</strong>
            <span>Lead desk</span>
          </div>
        </div>

        <label className="search-field">
          <Search size={17} />
          <input
            value={filters.search}
            onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
            placeholder="Поиск по заявкам"
          />
        </label>

        <section className="filter-group">
          <div className="filter-title">
            <Languages size={16} />
            <span>Язык</span>
          </div>
          <div className="segmented">
            {languageOptions.map((option) => (
              <button
                key={option.value}
                className={filters.language === option.value ? "is-active" : ""}
                type="button"
                onClick={() => setFilters((current) => ({ ...current, language: option.value }))}
              >
                {option.label}
              </button>
            ))}
          </div>
        </section>

        <section className="filter-group">
          <div className="filter-title">
            <Filter size={16} />
            <span>Статус</span>
          </div>
          <div className="stack">
            {statusOptions.map((option) => (
              <button
                key={option.value}
                className={`filter-row ${filters.status === option.value ? "is-active" : ""}`}
                type="button"
                onClick={() => setFilters((current) => ({ ...current, status: option.value }))}
              >
                <span>{option.label}</span>
                {filters.status === option.value ? <Check size={15} /> : null}
              </button>
            ))}
          </div>
        </section>

        <section className="filter-group">
          <div className="filter-title">
            <Sparkles size={16} />
            <span>Релевантность</span>
          </div>
          <input
            className="range"
            max="100"
            min="0"
            step="5"
            type="range"
            value={filters.minScore}
            onChange={(event) =>
              setFilters((current) => ({ ...current, minScore: Number(event.target.value) }))
            }
          />
          <div className="range-caption">от {filters.minScore} баллов</div>
        </section>

        <section className="filter-group sources-list">
          <div className="filter-title">
            <Globe2 size={16} />
            <span>Источники</span>
          </div>
          <button
            className={`filter-row ${filters.sourceId === "all" ? "is-active" : ""}`}
            type="button"
            onClick={() => setFilters((current) => ({ ...current, sourceId: "all" }))}
          >
            <span>Все источники</span>
            <span className="counter">{sources.reduce((sum, source) => sum + source.leadCount, 0)}</span>
          </button>
          {sources.map((source) => (
            <button
              key={source.id}
              className={`filter-row ${filters.sourceId === source.id ? "is-active" : ""}`}
              type="button"
              onClick={() => setFilters((current) => ({ ...current, sourceId: source.id }))}
              title={sourceRunTitle(source)}
            >
              <span className="source-name">
                <span className={`source-dot is-${source.run.status}`} aria-hidden="true" />
                <span className="source-title">{source.title}</span>
              </span>
              <span className={source.enabled ? "counter" : "counter muted"}>{source.leadCount}</span>
            </button>
          ))}
        </section>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <h1>Лента заявок</h1>
            <p>{isLoading ? "Обновление..." : `${leads.length} заявок в текущем срезе`}</p>
          </div>
          <button className="refresh-button" type="button" onClick={refreshDemo}>
            <RefreshCw size={17} />
            Обновить демо
          </button>
        </header>

        <div className="metric-strip" aria-label="Сводка">
          <div className="metric">
            <span>Новые</span>
            <strong>{stats.newCount}</strong>
          </div>
          <div className="metric">
            <span>Горячие</span>
            <strong>{stats.hotCount}</strong>
          </div>
          <div className="metric">
            <span>В работе</span>
            <strong>{stats.claimedCount}</strong>
          </div>
          <div className="metric wide">
            <span>Активные источники</span>
            <strong>{sources.filter((source) => source.enabled).length}/{sources.length}</strong>
          </div>
        </div>

        {error ? <div className="error-banner">{error}</div> : null}

        <div className="content-grid">
          <section className="lead-list" aria-label="Заявки">
            {leads.map((lead) => (
              <button
                key={lead.id}
                className={`lead-row ${selectedLead?.id === lead.id ? "is-selected" : ""}`}
                type="button"
                onClick={() => setSelectedId(lead.id)}
              >
                <div className="score-badge">{lead.score}</div>
                <div className="lead-main">
                  <div className="lead-title-line">
                    <h2>{lead.title}</h2>
                    <span className={`status-pill status-${lead.status}`}>{statusLabels[lead.status]}</span>
                  </div>
                  <p>{lead.body}</p>
                  <div className="lead-meta">
                    <span>{sourceTitle(sources, lead.sourceId)}</span>
                    <span>{lead.language.toUpperCase()}</span>
                    {lead.budget ? <span>{lead.budget}</span> : null}
                    <span>{formatDate(lead.postedAt)}</span>
                  </div>
                </div>
                <ChevronRight className="row-chevron" size={18} />
              </button>
            ))}

            {!isLoading && leads.length === 0 ? (
              <div className="empty-state">В текущем срезе нет заявок.</div>
            ) : null}
          </section>

          <aside className="detail-panel" aria-label="Детали заявки">
            {selectedLead ? (
              <>
                <div className="detail-heading">
                  <div className="score-large">{selectedLead.score}</div>
                  <div>
                    <h2>{selectedLead.title}</h2>
                    <p>{sourceTitle(sources, selectedLead.sourceId)}</p>
                  </div>
                </div>

                <div className="detail-actions">
                  <button className="primary-action" type="button" onClick={claimSelected}>
                    <UserCheck size={17} />
                    Забрать
                  </button>
                  {selectedLead.url ? (
                    <a className="secondary-action" href={selectedLead.url} rel="noreferrer" target="_blank">
                      <ExternalLink size={17} />
                      Открыть
                    </a>
                  ) : null}
                </div>

                <dl className="facts">
                  <div>
                    <dt>Автор</dt>
                    <dd>{selectedLead.author ?? "не указан"}</dd>
                  </div>
                  <div>
                    <dt>Бюджет</dt>
                    <dd>{selectedLead.budget ?? "не указан"}</dd>
                  </div>
                  <div>
                    <dt>Дедлайн</dt>
                    <dd>{selectedLead.deadline ?? "не указан"}</dd>
                  </div>
                  <div>
                    <dt>Опубликовано</dt>
                    <dd>{formatDate(selectedLead.postedAt)}</dd>
                  </div>
                </dl>

                <section className="detail-section">
                  <h3>Текст заявки</h3>
                  <p>{selectedLead.body}</p>
                </section>

                <section className="detail-section">
                  <h3>Отклик</h3>
                  <p>{replyAngle(selectedLead)}</p>
                </section>

                <section className="detail-section">
                  <h3>Сигналы</h3>
                  <div className="tags">
                    {selectedLead.tags.map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                  <ul className="reasons">
                    {selectedLead.scoreReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </section>

                <section className="status-actions">
                  <button type="button" onClick={() => setSelectedStatus("triaged")}>
                    <ShieldCheck size={16} />
                    Разобрана
                  </button>
                  <button type="button" onClick={() => setSelectedStatus("archived")}>
                    <Archive size={16} />
                    Архив
                  </button>
                  <button type="button" onClick={() => setSelectedStatus("new")}>
                    <Clock3 size={16} />
                    Новая
                  </button>
                </section>
              </>
            ) : (
              <div className="empty-state">Выберите заявку.</div>
            )}
          </aside>
        </div>
      </section>
    </main>
  );
}
