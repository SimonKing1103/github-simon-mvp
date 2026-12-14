import { createRouter, createWebHashHistory } from 'vue-router'
import Workbench from '../views/Workbench.vue'
import Servers from '../views/Servers.vue'
import Projects from '../views/Projects.vue'
import Logs from '../views/Logs.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'workbench', component: Workbench },
    { path: '/servers', name: 'servers', component: Servers },
    { path: '/projects', name: 'projects', component: Projects },
    { path: '/logs', name: 'logs', component: Logs }
  ]
})

export default router
