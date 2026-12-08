import { AgentsPanel } from "./components/AgentsPanel";
import { ServicesTable } from "./components/ServicesTable";

export function App() {
  return (
    <main className="page">
      <header className="page__header">
        <h1>Monitoramento de serviços</h1>
        <p className="muted">Atualiza a cada 3 segundos.</p>
      </header>
      <AgentsPanel />
      <ServicesTable />
    </main>
  );
}
