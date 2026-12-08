import type { ReactNode } from "react";
import type { useManualCheck } from "../hooks/use-manual-check";
import type { Agent, CheckResult, CreatedAgent, Service } from "./api.types";

export type ErrorBannerProps = {
  title: string;
  error: Error | null;
  lastUpdatedAt: number;
};

export type FormFieldProps = {
  label: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
};

export type ServiceRowProps = {
  service: Service;
};

export type StatusBarProps = {
  checks: CheckResult[];
  faded?: boolean;
};

export type AgentGroup = {
  agent: Pick<Agent, "id" | "name" | "status" | "last_seen_at">;
  services: Service[];
};

export type AgentSectionProps = {
  group: AgentGroup;
};

export type SummaryProps = {
  agents: Agent[];
  services: Service[];
};

export type AgentTokenNoticeProps = {
  agent: CreatedAgent;
  onClose: () => void;
};

export type IconProps = {
  children: ReactNode;
};

export type ManualCheckState = ReturnType<typeof useManualCheck>;

export type ManualCheckProps = {
  service: Service;
  manualCheck: ManualCheckState;
};

export type ManualCheckResultProps = {
  manualCheck: ManualCheckState;
};

