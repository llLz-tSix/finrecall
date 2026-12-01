import { createRoot } from 'react-dom/client'
import '@fontsource-variable/golos-text'
import './tokens.css'
import './styles.css'
import './motion.css'
import { App } from './App'
import { startTelegram } from './telegram'

const root = document.getElementById('root')
if (!root) throw new Error('Не найден контейнер приложения.')
createRoot(root).render(<App />)
startTelegram()
