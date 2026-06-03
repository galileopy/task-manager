import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Placeholder from './components/Placeholder';
import { ToastProvider } from './components/Toast';
import Capture from './views/Capture';
import Inbox from './views/Inbox';
import ProjectDetail from './views/ProjectDetail';
import Projects from './views/Projects';
import Ready from './views/Ready';
import Review from './views/Review';
import Settings from './views/Settings';
import Someday from './views/Someday';
import Tickler from './views/Tickler';
import Today from './views/Today';
import Waiting from './views/Waiting';

// Phase 4: views are ported one at a time; remaining targets render a Placeholder.
// ToastProvider wraps the whole tree so any view can flash a message.
export default function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Capture />} />
          <Route path="today" element={<Today />} />
          <Route path="ready" element={<Ready />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="waiting" element={<Waiting />} />
          <Route path="tickler" element={<Tickler />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projects/:id" element={<ProjectDetail />} />
          <Route path="someday" element={<Someday />} />
          <Route path="review" element={<Review />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Placeholder name="Not found" />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}
