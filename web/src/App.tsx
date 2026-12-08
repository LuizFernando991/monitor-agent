import { CreateAgentForm } from "./components/CreateAgentForm";
import { CreateServiceForm } from "./components/CreateServiceForm";
import { Dashboard } from "./components/Dashboard";

export function App() {
  return (
    <main className="page">
      <header className="page__header">
        <div>
          <h1>Monitoramento de serviços</h1>
          <p className="muted">Disponibilidade por agente · atualiza a cada 3 segundos</p>
        </div>
      </header>
      <div className="forms">
        <CreateAgentForm />
        <CreateServiceForm />
      </div>
      <Dashboard />
    </main>
  );
}
