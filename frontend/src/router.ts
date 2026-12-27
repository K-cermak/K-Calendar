import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { queryClient } from '@/api/queryClient'
import { configQuery, meQuery } from '@/api/session'
import { installLayers, layersSettled } from '@/history'

declare module 'vue-router' {
  interface RouteMeta {
    /** Reachable without signing in. */
    public?: boolean
    /** Only for visitors who are not signed in; signed-in users go to the calendar. */
    guestOnly?: boolean
    admin?: boolean
  }
}

const AppShell = () => import('@/views/AppShell.vue')

export const VIEWS = ['month', 'week', 'day', 'agenda'] as const
export type CalendarView = (typeof VIEWS)[number]

export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: AppShell },
  {
    path: `/:view(${VIEWS.join('|')})/:date(\\d{4}-\\d{2}-\\d{2})?`,
    name: 'calendar',
    component: AppShell,
  },
  { path: '/event/:occurrenceId', name: 'event', component: AppShell },
  {
    path: '/settings',
    component: () => import('@/views/SettingsView.vue'),
    children: [
      { path: '', redirect: '/settings/profile' },
      {
        path: 'profile',
        name: 'settings-profile',
        component: () => import('@/views/settings/ProfileSettings.vue'),
      },
      {
        path: 'security',
        name: 'settings-security',
        component: () => import('@/views/settings/SecuritySettings.vue'),
      },
      {
        path: 'tokens',
        name: 'settings-tokens',
        component: () => import('@/views/settings/TokenSettings.vue'),
      },
      {
        path: 'device',
        name: 'settings-device',
        component: () => import('@/views/settings/DeviceSettings.vue'),
      },
      {
        path: 'about',
        name: 'settings-about',
        component: () => import('@/views/settings/AboutSettings.vue'),
      },
    ],
  },
  {
    path: '/admin',
    component: () => import('@/views/AdminView.vue'),
    meta: { admin: true },
    children: [
      { path: '', redirect: '/admin/users' },
      {
        path: 'users',
        name: 'admin-users',
        component: () => import('@/views/admin/AdminUsers.vue'),
      },
      {
        path: 'sign-in',
        name: 'admin-sign-in',
        component: () => import('@/views/admin/AdminSignIn.vue'),
      },
      {
        path: 'email',
        name: 'admin-email',
        component: () => import('@/views/admin/AdminEmail.vue'),
      },
      {
        path: 'instance',
        name: 'admin-instance',
        component: () => import('@/views/admin/AdminInstance.vue'),
      },
    ],
  },
  {
    path: '/setup',
    name: 'setup',
    component: () => import('@/views/auth/SetupView.vue'),
    meta: { public: true },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/auth/LoginView.vue'),
    meta: { public: true, guestOnly: true },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/auth/RegisterView.vue'),
    meta: { public: true, guestOnly: true },
  },
  {
    path: '/invite/:token',
    name: 'invite',
    component: () => import('@/views/auth/InviteView.vue'),
    meta: { public: true },
  },
  {
    path: '/reset/:token',
    name: 'reset',
    component: () => import('@/views/auth/ResetView.vue'),
    meta: { public: true },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { public: true },
  },
]

export const router = createRouter({ history: createWebHistory(), routes })

installLayers(router)

router.beforeEach(async (to) => {
  let config
  try {
    config = await queryClient.ensureQueryData(configQuery)
  } catch {
    // Without the server there is nothing to decide with; the page shows its own error.
    return true
  }
  if (config.setup_required) {
    return to.name === 'setup' ? true : { name: 'setup' }
  }
  const me = await queryClient.ensureQueryData(meQuery).catch(() => null)
  if (to.name === 'setup') return { name: me ? 'home' : 'login' }
  if (to.meta.guestOnly && me) return { name: 'home' }
  if (!to.meta.public && !me) {
    return { name: 'login', query: to.fullPath === '/' ? {} : { next: to.fullPath } }
  }
  if (to.meta.admin && !me?.is_admin) return { name: 'home' }
  return true
})

/**
 * Back to the page the user came from inside the app, so the page being left does not stay in the
 * history to come back to; a page opened directly goes to `fallback` instead.
 */
export async function goBack(fallback: string): Promise<void> {
  // A layer closing on the way out (a sheet, a confirmation) first takes its own entry back.
  await layersSettled()
  if (window.history.state?.back) router.back()
  else await router.replace(fallback)
}

/**
 * Whether a redirect target stays on this site. Browsers read a backslash as a slash and drop tabs
 * and newlines, so "/\evil.test" would leave it.
 */
export function isLocalPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    ![...value].some((c) => c === '\\' || c < ' ' || c === '\x7f')
  )
}

/** Where to go after signing in: the page that sent the user to the login screen, if it is ours. */
export function afterSignIn(next: unknown): string {
  return isLocalPath(next) ? next : '/'
}
