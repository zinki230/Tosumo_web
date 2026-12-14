import { useState, type FormEvent } from 'react'
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react'
import { authApi } from '../services/api'
import { ErrorBanner, PageHeader } from '../components/ui'

export default function PasswordSettings() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSuccess('')
    if (newPassword !== confirmation) {
      setError('La confirmation ne correspond pas au nouveau mot de passe.')
      return
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword) || newPassword.length < 8) {
      setError('Choisissez au moins 8 caractères avec une majuscule, une minuscule et un chiffre.')
      return
    }

    setLoading(true)
    try {
      await authApi.changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmation('')
      setSuccess('Votre mot de passe a été modifié.')
    } catch (cause: unknown) {
      const responseMessage = (cause as { response?: { data?: { message?: string } } })?.response?.data?.message
      setError(responseMessage === 'Current password is incorrect'
        ? 'Le mot de passe actuel est incorrect.'
        : responseMessage || 'Le mot de passe n’a pas pu être modifié. Réessayez.')
    } finally {
      setLoading(false)
    }
  }

  return <div className="mx-auto max-w-3xl p-5 md:p-8">
    <PageHeader title="Mot de passe" subtitle="Modifiez le mot de passe de votre compte administrateur." />
    <form onSubmit={(event) => void submit(event)} className="card mt-5 max-w-2xl space-y-5 p-6">
      <div className="flex items-start gap-3 rounded-xl bg-primary-50 p-4 text-primary-900">
        <ShieldCheck size={20} className="mt-0.5 shrink-0" />
        <p className="text-sm">Pour protéger l’accès à votre établissement, utilisez un mot de passe personnel et ne le partagez pas.</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {success && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{success}</div>}
      <label className="block text-sm font-medium text-slate-700">Mot de passe actuel
        <input className="input mt-1" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
      </label>
      <label className="block text-sm font-medium text-slate-700">Nouveau mot de passe
        <input className="input mt-1" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
        <span className="mt-1 block text-xs font-normal text-slate-500">8 caractères minimum, avec une majuscule, une minuscule et un chiffre.</span>
      </label>
      <label className="block text-sm font-medium text-slate-700">Confirmer le nouveau mot de passe
        <input className="input mt-1" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
      </label>
      <div className="flex justify-end">
        <button className="btn-primary" disabled={loading || !currentPassword || !newPassword || !confirmation}>
          {loading ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
          {loading ? 'Modification…' : 'Modifier le mot de passe'}
        </button>
      </div>
    </form>
  </div>
}
