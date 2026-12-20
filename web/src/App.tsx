import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { useCardSession } from './hooks/useCardSession'
import { SaveProvider } from './hooks/useSave'
import { useTheme } from './hooks/useTheme'
import { AboutPage } from './pages/AboutPage'
import { CardPage } from './pages/CardPage'
import { HistoryPage } from './pages/HistoryPage'

export function AppRoutes() {
  const { theme, toggle } = useTheme()
  const session = useCardSession()
  return (
    <SaveProvider>
      <div className="app">
        <Header theme={theme} onToggleTheme={toggle} />
        <main className="main">
          <Routes>
            <Route path="/" element={<CardPage session={session} />} />
            <Route path="/w/:slug" element={<CardPage session={session} />} />
            <Route path="/today" element={<CardPage session={session} />} />
            <Route path="/revisit" element={<CardPage session={session} />} />
            <Route path="/history" element={<HistoryPage session={session} />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Footer />
      </div>
    </SaveProvider>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
