import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { SaveProvider } from './hooks/useSave'
import { useTheme } from './hooks/useTheme'
import { AboutPage } from './pages/AboutPage'
import { CardPage } from './pages/CardPage'
import { HistoryPage } from './pages/HistoryPage'

export function AppRoutes() {
  const { theme, toggle } = useTheme()
  return (
    <SaveProvider>
      <div className="app">
        <Header theme={theme} onToggleTheme={toggle} />
        <main className="main">
          <Routes>
            <Route path="/" element={<CardPage />} />
            <Route path="/w/:slug" element={<CardPage />} />
            <Route path="/today" element={<CardPage />} />
            <Route path="/history" element={<HistoryPage />} />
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
