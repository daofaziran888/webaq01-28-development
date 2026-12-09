import { createApp } from 'vue'

import App from './App.vue'
import { useRoutePath } from './router'
import './styles/global.css'

useRoutePath()
const app = createApp(App)
app.mount('#app')
