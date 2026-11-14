import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

// The clinician viewer is lazy-loaded and contains no AI code.
const BriefViewer = lazy(() => import('../viewer/BriefViewer'));

function Home() {
  return (
    <main>
      <h1>Inclusion</h1>
      <p>Private clinical-trial screening, on your device.</p>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/b/:id" element={<BriefViewer />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
