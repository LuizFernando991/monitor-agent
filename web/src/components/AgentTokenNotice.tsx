import { useState } from "react";
import type { AgentTokenNoticeProps } from "../types/components.types";

export function AgentTokenNotice({ agent, onClose }: AgentTokenNoticeProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(agent.token);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  };

  return (
    <div className="token-notice" role="status">
      <p>
        Agente <strong>{agent.name}</strong> criado. Copie o token agora: <strong>ele não será exibido de novo</strong>.
      </p>
      <div className="token-notice__token">
        <code className="mono">{agent.token}</code>
        <button type="button" className="button" onClick={copyToken}>
          {copyStatus === "copied" ? "Copiado" : "Copiar"}
        </button>
      </div>
      {copyStatus === "failed" && (
        <p className="field__error">Não foi possível copiar. Selecione o token e copie manualmente.</p>
      )}
      <p className="small muted">
        Para rodar este agente, coloque <code className="mono">AGENT_TOKEN=…</code> no <code className="mono">.env</code>{" "}
        ou passe na linha de comando: <code className="mono">AGENT_TOKEN=… .venv/bin/python -m monitor_agent</code>
      </p>
      <div>
        <button type="button" className="button" onClick={onClose}>
          Já copiei, fechar
        </button>
      </div>
    </div>
  );
}
