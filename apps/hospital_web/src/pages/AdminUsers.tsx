import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search, Shield, UserRound, RefreshCw, Power, Download, UserPlus } from 'lucide-react'
import { adminApi, institutionsApi, type AdminRole, type AdminUser, type Institution } from '../services/api'
import { Badge, ErrorBanner, PageHeader, PageLoader, formatDate } from '../components/ui'

const roleLabel: Record<string, string> = {
  patient: 'Patient', doctor: 'Médecin', institution_admin: 'Centre de santé', admin: 'Administrateur', superadmin: 'Super administrateur',
}

export default function AdminUsers() {
  let isSuperadmin = false
  try { isSuperadmin = JSON.parse(localStorage.getItem('tosumo_user') ?? '{}')?.role === 'superadmin' } catch { isSuperadmin = false }
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [staffOpen, setStaffOpen] = useState(false)
  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [roles, setRoles] = useState<AdminRole[]>([])
  const [roleEditor, setRoleEditor] = useState<AdminRole | 'new' | null>(null)
  const [roleForm, setRoleForm] = useState({ name: '', permissions: [] as string[] })
  const [staff, setStaff] = useState({ email: '', phone: '', password: '', role: 'admin', institutionId: '' })
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setUsers(await adminApi.users()) }
    catch { setError('Les comptes n’ont pas pu être chargés. Vérifiez vos droits administrateur et réessayez.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])
  useEffect(() => { void institutionsApi.managed().then(setInstitutions).catch(() => setInstitutions([])) }, [])
  useEffect(() => { if (isSuperadmin) void adminApi.roles().then(setRoles).catch(() => setRoles([])) }, [isSuperadmin])

  const filtered = useMemo(() => users.filter((user) => {
    const term = search.trim().toLowerCase()
    return (!term || `${user.email ?? ''} ${user.phone ?? ''} ${user.id}`.toLowerCase().includes(term))
      && (!role || user.role === role)
      && (status === '' || String(user.isActive) === status)
  }), [users, search, role, status])

  async function toggle(user: AdminUser) {
    if (user.role === 'superadmin') {
      setError('Un compte superadmin ne peut pas être suspendu.')
      return
    }
    if (!window.confirm(`${user.isActive ? 'Suspendre' : 'Réactiver'} l’accès de ${user.email || user.phone || 'ce compte'} ?`)) return
    setSaving(user.id); setError('')
    try {
      await adminApi.toggleUserStatus(user.id)
      setUsers((current) => current.map((item) => item.id === user.id ? { ...item, isActive: !item.isActive } : item))
    } catch { setError('Le statut du compte n’a pas pu être modifié.') }
    finally { setSaving(null) }
  }

  async function changeRole(user: AdminUser, nextRole: string) {
    setSaving(user.id); setError('')
    try { await adminApi.updateUserRole(user.id, nextRole); setUsers((items) => items.map((item) => item.id === user.id ? { ...item, role: nextRole } : item)) }
    catch (err: any) { setError(err.response?.data?.message || 'Le rôle n’a pas pu être modifié.') }
    finally { setSaving(null) }
  }
  async function createStaff(event: React.FormEvent) {
    event.preventDefault(); setError(''); setSaving('new')
    try { await adminApi.createStaff(staff); setStaffOpen(false); setStaff({ email: '', phone: '', password: '', role: 'admin', institutionId: '' }); await load() }
    catch (err: any) { setError(err.response?.data?.message || 'Le compte d’équipe n’a pas pu être créé.') }
    finally { setSaving(null) }
  }
  async function saveRole(event: React.FormEvent) {
    event.preventDefault(); setError(''); setSaving('role')
    try {
      if (roleEditor && roleEditor !== 'new') await adminApi.updateRole(roleEditor.id, roleForm)
      else await adminApi.createRole(roleForm)
      setRoleEditor(null); setRoles(await adminApi.roles())
    } catch (err: any) { setError(err.response?.data?.message || 'Le rôle n’a pas pu être enregistré.') }
    finally { setSaving(null) }
  }
  const permissionOptions = [['dashboard.read','Tableau de bord'],['patients.read','Voir les patients'],['patients.manage','Gérer les patients'],['doctors.read','Voir les médecins'],['doctors.manage','Gérer les médecins'],['appointments.read','Voir les rendez-vous'],['appointments.manage','Gérer les rendez-vous'],['institutions.manage','Gérer les établissements'],['users.manage','Gérer les comptes et rôles'],['audit.read','Voir les journaux'],['reports.export','Exporter les rapports']]
  function exportCsv() {
    const csv = [['Email', 'Téléphone', 'Rôle', 'Actif', 'Email vérifié', 'Créé le'], ...filtered.map((u) => [u.email ?? '', u.phone ?? '', u.role, String(u.isActive), String(u.isEmailVerified), u.createdAt])].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })); link.download = 'tosumo-comptes.csv'; link.click(); URL.revokeObjectURL(link.href)
  }

  return <div className="mx-auto max-w-7xl p-5 md:p-8">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><PageHeader title="Comptes utilisateurs" subtitle="Gérez les patients, les praticiens et les accès du personnel." /><div className="flex gap-2">{isSuperadmin && <button className="btn-secondary" onClick={() => { setRoleForm({ name: '', permissions: [] }); setRoleEditor('new') }}><Shield size={15} />Créer un rôle</button>}<button className="btn-secondary" onClick={exportCsv}><Download size={15} />Exporter CSV</button><button className="btn-primary" onClick={() => { setStaff({ ...staff, role: isSuperadmin ? 'admin' : 'institution_admin' }); setStaffOpen(true) }}><UserPlus size={15} />Créer un compte staff</button></div></div>
    <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
      {[['Tous les comptes', users.length], ['Patients', users.filter((u) => u.role === 'patient').length], ['Médecins', users.filter((u) => u.role === 'doctor').length], ['Comptes actifs', users.filter((u) => u.isActive).length]].map(([label, value]) => <div key={String(label)} className="card p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div>)}
    </div>
    {error && <div className="mb-4"><ErrorBanner message={error} /></div>}
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row">
        <label className="relative flex-1"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input className="input pl-9" placeholder="Rechercher par téléphone, email ou identifiant" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <select className="input md:w-52" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Tous les rôles</option>{Object.entries(roleLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}{roles.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select>
        <select className="input md:w-44" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tous les statuts</option><option value="true">Actifs</option><option value="false">Suspendus</option></select>
        <button className="btn-secondary justify-center" onClick={() => void load()} aria-label="Actualiser"><RefreshCw size={16} /></button>
      </div>
      {loading ? <div className="p-10"><PageLoader /></div> : filtered.length === 0 ? <div className="p-12 text-center text-sm text-slate-500">Aucun compte ne correspond à ces filtres.</div> : <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-5 py-3">Compte</th><th className="px-5 py-3">Rôle / permission</th><th className="px-5 py-3">Vérification email</th><th className="px-5 py-3">Créé le</th><th className="px-5 py-3">Dernière connexion</th><th className="px-5 py-3">Accès</th><th className="px-5 py-3">Action</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{filtered.map((user) => <tr key={user.id} className="hover:bg-slate-50/70"><td className="px-5 py-4"><div className="flex items-center gap-3"><div className="rounded-full bg-primary-50 p-2 text-primary-700"><UserRound size={16} /></div><div><p className="font-medium text-slate-900">{user.email || user.phone || 'Contact non renseigné'}</p><p className="font-mono text-[10px] text-slate-400">{user.id}</p></div></div></td><td className="px-5 py-4"><select className="input min-w-44" value={user.role} disabled={saving === user.id || user.role === 'superadmin' || (!isSuperadmin && !['patient','doctor'].includes(user.role))} onChange={(event) => void changeRole(user, event.target.value)}>{Object.entries(roleLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}{roles.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select>{isSuperadmin && roles.find((item) => item.slug === user.role) && <button className="mt-1 text-xs text-primary-700 underline" onClick={() => { const selected = roles.find((item) => item.slug === user.role)!; setRoleForm({ name: selected.name, permissions: selected.permissions }); setRoleEditor(selected) }}>Modifier les privilèges</button>}</td><td className="px-5 py-4"><Badge variant={user.isEmailVerified ? 'green' : 'yellow'}>{user.isEmailVerified ? 'Vérifié' : 'À vérifier'}</Badge></td><td className="px-5 py-4 text-slate-600">{formatDate(user.createdAt)}</td><td className="px-5 py-4 text-slate-600">{formatDate(user.lastLoginAt ?? undefined)}</td><td className="px-5 py-4"><Badge variant={user.isActive ? 'green' : 'red'}>{user.isActive ? 'Actif' : 'Suspendu'}</Badge></td><td className="px-5 py-4"><button onClick={() => void toggle(user)} disabled={saving === user.id || user.role === 'superadmin'} title={user.role === 'superadmin' ? 'Le compte superadmin est protégé' : undefined} className={user.role === 'superadmin' ? 'btn-secondary text-slate-500' : user.isActive ? 'btn-secondary text-red-700' : 'btn-secondary text-green-700'}><Power size={14} />{user.role === 'superadmin' ? 'Protégé' : saving === user.id ? 'Mise à jour…' : user.isActive ? 'Suspendre' : 'Réactiver'}</button></td></tr>)}</tbody>
      </table></div>}
      {!loading && <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{filtered.length} compte{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''} · {users.length} au total</div>}
    </section>
    {staffOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"><form onSubmit={(e) => void createStaff(e)} className="card w-full max-w-xl space-y-4 p-6"><h2 className="text-lg font-semibold">Créer un compte du personnel</h2><label className="block text-sm">Email<input className="input mt-1" type="email" required value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} /></label><label className="block text-sm">Téléphone<input className="input mt-1" required value={staff.phone} onChange={(e) => setStaff({ ...staff, phone: e.target.value })} /></label><label className="block text-sm">Mot de passe temporaire<input className="input mt-1" type="password" minLength={8} required value={staff.password} onChange={(e) => setStaff({ ...staff, password: e.target.value })} /></label><label className="block text-sm">Rôle<select className="input mt-1" value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}>{isSuperadmin && <option value="admin">Administrateur système</option>}<option value="institution_admin">Administrateur d’établissement</option>{isSuperadmin && roles.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}</select></label>{staff.role === 'institution_admin' && <label className="block text-sm">Établissement<select className="input mt-1" required value={staff.institutionId} onChange={(e) => setStaff({ ...staff, institutionId: e.target.value })}><option value="">Sélectionner</option>{institutions.map((i) => <option key={i.id} value={i.id}>{i.name} — {i.city}</option>)}</select></label>}<div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setStaffOpen(false)}>Annuler</button><button className="btn-primary" disabled={saving === 'new'}>{saving === 'new' ? 'Création…' : 'Créer le compte'}</button></div></form></div>}
    {roleEditor && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"><form onSubmit={(e) => void saveRole(e)} className="card max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto p-6"><h2 className="text-lg font-semibold">{roleEditor === 'new' ? 'Créer un rôle' : 'Modifier les privilèges'}</h2><label className="block text-sm">Nom du rôle<input className="input mt-1" required minLength={2} maxLength={60} value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} /></label><fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium">Privilèges accordés</legend>{permissionOptions.map(([key,label]) => <label key={key} className="flex items-center gap-2 rounded border border-slate-200 p-2 text-sm"><input type="checkbox" checked={roleForm.permissions.includes(key)} onChange={(e) => setRoleForm({ ...roleForm, permissions: e.target.checked ? [...roleForm.permissions,key] : roleForm.permissions.filter((p) => p !== key) })} />{label}</label>)}</fieldset><div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setRoleEditor(null)}>Annuler</button><button className="btn-primary" disabled={saving === 'role'}>{saving === 'role' ? 'Enregistrement…' : 'Enregistrer le rôle'}</button></div></form></div>}
  </div>
}
