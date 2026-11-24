import { Route, Routes } from 'react-router-dom';
import Header from './components/Header.jsx';
import Landing from './pages/Landing.jsx';
import Events from './pages/Events.jsx';
import EventDetail from './pages/EventDetail.jsx';
import MyBadges from './pages/MyBadges.jsx';
import Badge from './pages/Badge.jsx';

export default function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/eventos" element={<Events />} />
        <Route path="/eventos/:id" element={<EventDetail />} />
        <Route path="/mis-insignias" element={<MyBadges />} />
        <Route path="/mis-insignias/:eventId" element={<MyBadges />} />
        <Route path="/insignia/:eventId/:attendeeId" element={<Badge />} />
      </Routes>
    </>
  );
}
