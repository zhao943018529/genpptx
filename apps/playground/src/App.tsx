import { useState } from 'react';
import { convertHtmlToPptx } from '@genpptx/core';

function App() {
  const [html, setHtml] = useState('');

  const handleExport = async () => {
    const blob = await convertHtmlToPptx(html);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'presentation.pptx';
    a.click();
  };

  return (
    <div>
      <h1>HTML to PPTX Playground</h1>
      <textarea value={html} onChange={(e) => setHtml(e.target.value)} />
      <button onClick={handleExport}>Export PPTX</button>
    </div>
  );
}

export default App;
