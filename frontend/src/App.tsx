import { Routes, Route } from 'react-router-dom';
import { Landing } from './components/Landing.tsx';
import { RoomPage } from './components/RoomPage.tsx';
import { LocalGame } from './components/LocalGame.tsx';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/room/:code" element={<RoomPage />} />
      <Route path="/local" element={<LocalGame />} />
    </Routes>
  );
}

export default App;
