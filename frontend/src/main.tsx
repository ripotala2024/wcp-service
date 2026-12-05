import { createRoot } from 'react-dom/client';

function App() {
  return (
    <main>
      <h1>WCP 水运工程造价</h1>
      <p>工程基座建设中。尚未接入认证、项目数据和造价计算。</p>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(<App />);
