import { render } from 'preact';
import './ui/theme.css';

// Punto de entrada. De momento solo comprueba que el esqueleto compila con el estilo elegido:
// el desarrollo empieza en la fase 3 (ver docs/06-fases.md).
function App() {
  return (
    <main style={{ padding: 'var(--sp-7)', display: 'flex', gap: 'var(--sp-5)', alignItems: 'center' }}>
      <img src="./icons/icon.svg" alt="" width={84} height={84} />
      <div>
        <h1>Gestor de Partidas de Rol</h1>
        <p style={{ color: 'var(--c-muted)', margin: 0 }}>En preparación.</p>
      </div>
    </main>
  );
}

render(<App />, document.getElementById('app')!);
