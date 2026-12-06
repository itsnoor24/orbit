import type { User } from '@supabase/supabase-js'
import { supabase } from './client'

export async function currentUser(): Promise<User | null> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return null
  return user
}

/** Restores the saved session, or starts one anonymous user. A refresh keeps the same id. */
export async function ensureSession(): Promise<User> {
  const existing = await currentUser()
  if (existing) return existing
  const { data: { session } } = await supabase.auth.getSession()
  if (session) await supabase.auth.signOut()
  const { data, error } = await supabase.auth.signInAnonymously()
  if (error || !data.user) {
    console.error(error)
    const disabled = /anonymous/i.test(error?.message ?? '')
    throw new Error(disabled
      ? 'Anonymous sign-in is turned off for this Supabase project.'
      : 'Orbit could not start a session.')
  }
  return data.user
}

/**
 * Attaches an email to the anonymous user without changing their id.
 * Profiles, attendance, and connections stay with that id.
 * OAuth linking also needs manual linking enabled in the Supabase dashboard.
 */
export async function linkPermanentIdentity(email: string) {
  const user = await currentUser()
  if (!user) throw new Error('Enter Orbit before creating a permanent account.')
  if (!user.is_anonymous) throw new Error('This account is already permanent.')
  const { data, error } = await supabase.auth.updateUser({ email })
  if (error) throw new Error(error.message)
  return data.user
}
