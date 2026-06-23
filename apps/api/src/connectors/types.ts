import type { RawLead, SourceConfigurationSummary, SourceDescriptor } from "../types.js";

export interface LeadConnector {
  source: SourceDescriptor;
  configuration?(): SourceConfigurationSummary;
  collect(): Promise<RawLead[]>;
}
