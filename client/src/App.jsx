import { Route, Routes } from 'react-router-dom';
import Header from './components/Header.jsx';
import Landing from './pages/Landing.jsx';
import Events from './pages/Events.jsx';
import EventDetail from './pages/EventDetail.jsx';
import MyBadges from './pages/MyBadges.jsx';
import BadgeDetail from './pages/BadgeDetail.jsx';
import Login from './pages/Login.jsx';
import Acceso from './pages/Acceso.jsx';
import Activar from './pages/Activar.jsx';
import Restablecer from './pages/Restablecer.jsx';
import Perfil from './pages/Perfil.jsx';
import Claim from './pages/Claim.jsx';
import Reclamar from './pages/Reclamar.jsx';
import Explora from './pages/Explora.jsx';
import EventoPublico from './pages/EventoPublico.jsx';
import VerPublico from './pages/VerPublico.jsx';
import { AuthProvider, RequireAuth, RequireAdmin } from './auth/AuthContext.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Header />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/acceso" element={<Acceso />} />
        <Route path="/activar" element={<Activar />} />
        <Route path="/restablecer" element={<Restablecer />} />
        <Route path="/claim" element={<Claim />} />
        <Route path="/reclamar" element={<Reclamar />} />
        <Route path="/explora" element={<Explora />} />
        <Route path="/explora/:id" element={<EventoPublico />} />
        <Route path="/v/:folio" element={<VerPublico />} />

        <Route path="/mis-insignias" element={<RequireAuth><MyBadges /></RequireAuth>} />
        <Route path="/mis-insignias/:folio" element={<RequireAuth><BadgeDetail /></RequireAuth>} />
        <Route path="/perfil" element={<RequireAuth><Perfil /></RequireAuth>} />

        <Route path="/eventos" element={<RequireAdmin><Events /></RequireAdmin>} />
        <Route path="/eventos/:id" element={<RequireAdmin><EventDetail /></RequireAdmin>} />
      </Routes>
    </AuthProvider>
  );
}
