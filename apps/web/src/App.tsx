import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Placeholder from './components/Placeholder';
import Capture from './views/Capture';
import Today from './views/Today';

// Phase 1: Capture (/) and Today are real, fetching live data through the proxy.
// The remaining nav targets render a Placeholder until Phase 4 ports each view.
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Capture />} />
        <Route path="today" element={<Today />} />
        <Route path="ready" element={<Placeholder name="Engage" />} />
        <Route path="inbox" element={<Placeholder name="Inbox" />} />
        <Route path="waiting" element={<Placeholder name="Waiting" />} />
        <Route path="tickler" element={<Placeholder name="Tickler" />} />
        <Route path="projects" element={<Placeholder name="Projects" />} />
        <Route path="someday" element={<Placeholder name="Someday/Maybe" />} />
        <Route path="review" element={<Placeholder name="Weekly review" />} />
        <Route path="settings" element={<Placeholder name="Settings" />} />
        <Route path="*" element={<Placeholder name="Not found" />} />
      </Route>
    </Routes>
  );
}
