import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import JoinSession from './pages/JoinSession';
import SessionSpace from './pages/SessionSpace';
import ExperimentalLyricsView from './pages/ExperimentalLyricsView';
import CrewView from './pages/CrewView';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './hooks/useAuth';

function App() {
  return (
    <AuthProvider>
      <Router>
        <div className="min-h-screen text-white">
          <Routes>
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <LandingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/join"
              element={
                <ProtectedRoute>
                  <JoinSession />
                </ProtectedRoute>
              }
            />
            <Route
              path="/session/:sessionId"
              element={
                <ProtectedRoute>
                  <SessionSpace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/experimental-lyrics/:sessionId?"
              element={
                <ProtectedRoute>
                  <ExperimentalLyricsView />
                </ProtectedRoute>
              }
            />
            {/* Crew passes authenticate with their own scoped custom token via /api/crew/auth */}
            <Route path="/crew/:token" element={<CrewView />} />
          </Routes>
        </div>
      </Router>
    </AuthProvider>
  );
}

export default App;
