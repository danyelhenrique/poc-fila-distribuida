import { useEffect, useState } from 'react';

export default function App() {
  const [token, setToken] = useState('');
  const [jobs, setJobs] = useState([]);
  const [input, setInput] = useState('Meu boleto veio errado');
  const [error, setError] = useState('');
  const headers = { authorization: `Bearer ${token}` };

  async function load() {
    if (!token) return;
    const res = await fetch('/api/jobs', { headers }).catch(() => null);
    if (res?.ok) { setJobs(await res.json()); setError(''); }
    else setError('API indisponível ou token inválido');
  }
  useEffect(() => { load(); const t = setInterval(load, 2000); return () => clearInterval(t); }, [token]);

  async function send(e) {
    e.preventDefault();
    await fetch('/api/jobs', { method: 'POST', headers, body: JSON.stringify({ key: crypto.randomUUID(), input }) });
    load();
  }
  const reprocess = async () => { await fetch('/api/jobs/reprocess', { method: 'POST', headers }); load(); };

  return (
    <main>
      <h1>Fila de tarefas</h1>
      <input type="password" placeholder="API_TOKEN" value={token} onChange={(e) => setToken(e.target.value)} />
      <form onSubmit={send}>
        <input className="wide" value={input} onChange={(e) => setInput(e.target.value)} aria-label="Chamado" />
        <button disabled={!token}>Enfileirar</button>
        <button type="button" onClick={reprocess} disabled={!token}>Reprocessar mortos</button>
      </form>
      <p className="err">{error}</p>
      <table>
        <thead><tr><th>Status</th><th>Tentativas</th><th>Modelo</th><th>ms</th><th>Saída</th></tr></thead>
        <tbody>{jobs.map((j) => <tr key={j.key}><td>{j.status}</td><td>{j.attempts}</td><td>{j.model}</td><td>{j.ms}</td><td>{j.output}</td></tr>)}</tbody>
      </table>
    </main>
  );
}
