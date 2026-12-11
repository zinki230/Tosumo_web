import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserPlus, Stethoscope, Clock, CheckCircle, XCircle, Pencil, Download, Save, X } from 'lucide-react'
import { adminApi } from '../services/api'
import { PageHeader, PageLoader, ErrorBanner, Avatar, Badge } from '../components/ui'

interface Doctor {
  id: string
  firstName: string
  lastName: string
  fullName: string
  phone: string
  email: string
  specialty: string
  licenseNumber: string
  isVerified: boolean
  isActive: boolean
  lastLoginAt: string | null
  role: string
  isPrimary: boolean
  createdAt: string
}

export default function DoctorsList() {
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Doctor | null>(null)
  const [saving, setSaving] = useState(false)
  const [editData, setEditData] = useState<Record<string, string>>({})
  const isSystemAdmin = ['admin', 'superadmin'].includes((() => { try { return JSON.parse(localStorage.getItem('tosumo_user') ?? '{}').role } catch { return '' } })())

  useEffect(() => {
    loadDoctors()
  }, [])

  const loadDoctors = async () => {
    try {
      {
        const data = await adminApi.doctors()
        setDoctors(data.map((doctor) => ({
          ...doctor,
          fullName: `${doctor.firstName} ${doctor.lastName}`.trim(),
          phone: doctor.user?.phone ?? '',
          email: doctor.user?.email ?? '',
          isActive: doctor.user?.isActive ?? false,
          lastLoginAt: doctor.user?.lastLoginAt ?? null,
          role: 'Médecin',
          isPrimary: Boolean(doctor.institutions?.[0]?.institution?.id),
        } as Doctor)))
      }
    } catch (err: any) {
      setError('Impossible de charger la liste des médecins')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  async function saveDoctor() {
    if (!editing) return
    setSaving(true); setError('')
    try {
      await adminApi.updateDoctor(editing.id, { ...editData, yearsOfExperience: Number(editData.yearsOfExperience || 0), consultationFee: Number(editData.consultationFee || 0), languages: editData.languages.split(',').map((v) => v.trim()).filter(Boolean) })
      await loadDoctors(); setEditing(null)
    } catch (err: any) { setError(err.response?.data?.message || 'La fiche médecin n’a pas pu être mise à jour.') }
    finally { setSaving(false) }
  }

  function exportCsv() {
    const rows = [['Nom', 'Téléphone', 'Email', 'Spécialité', 'Licence', 'Ville', 'Établissement', 'Vérifié', 'Actif'], ...doctors.map((d) => [d.fullName, d.phone, d.email, d.specialty, d.licenseNumber, (d as any).city || '', (d as any).institutions?.[0]?.institution?.name || '', String(d.isVerified), String(d.isActive)])]
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })); link.download = 'tosumo-medecins.csv'; link.click(); URL.revokeObjectURL(link.href)
  }

  if (loading) {
    return (
      <div className="p-8">
        <PageLoader />
      </div>
    )
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <PageHeader title="Médecins" subtitle={isSystemAdmin ? 'Consultez les praticiens enregistrés sur TOSUMO.' : 'Gérez les comptes des médecins de votre établissement'} />
        <button onClick={exportCsv} disabled={!doctors.length} className="btn-secondary"><Download size={15} />CSV</button>
        {!isSystemAdmin && <Link
          to="/medecins/nouveau"
          className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-medium"
        >
          <UserPlus className="w-4 h-4" />
          Nouveau médecin
        </Link>}
      </div>

      {error && (
        <div className="mb-6">
          <ErrorBanner message={error} />
        </div>
      )}

      {doctors.length === 0 ? (
        <div className="card p-12 text-center">
          <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Stethoscope className="w-8 h-8 text-slate-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900 mb-2">Aucun médecin</h3>
          <p className="text-slate-600 mb-6">Vous n'avez pas encore créé de compte médecin.</p>
          <Link
            to="/medecins/nouveau"
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-medium"
          >
            <UserPlus className="w-4 h-4" />
            Créer le premier compte
          </Link>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-100 bg-slate-50">
                  <th className="px-5 py-3 font-medium">Médecin</th>
                  <th className="px-5 py-3 font-medium">Contact</th>
                  <th className="px-5 py-3 font-medium">Spécialité</th>
                  <th className="px-5 py-3 font-medium">Ville / établissement</th>
                  <th className="px-5 py-3 font-medium">Tarif</th>
                  <th className="px-5 py-3 font-medium">N° Licence</th>
                  <th className="px-5 py-3 font-medium">Statut</th>
                  <th className="px-5 py-3 font-medium">Dernière connexion</th>
                  <th className="px-5 py-3 font-medium">Fiche</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {doctors.map((doctor) => (
                  <tr key={doctor.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <Avatar name={doctor.fullName} size="sm" />
                        <div>
                          <p className="font-medium text-slate-900">Dr {doctor.fullName}</p>
                          <p className="text-xs text-slate-500">{doctor.role || 'Médecin'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <p className="text-slate-700">{doctor.phone}</p>
                      {doctor.email && doctor.email.includes('@') && (
                        <p className="text-xs text-slate-500">{doctor.email}</p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-slate-600">{doctor.specialty}</td>
                    <td className="px-5 py-4 text-slate-600">{[(doctor as any).city, (doctor as any).institutions?.[0]?.institution?.name].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-5 py-4 text-slate-600">{Number((doctor as any).consultationFee ?? 0).toLocaleString('fr-FR')} FCFA</td>
                    <td className="px-5 py-4">
                      <span className="font-mono text-xs text-slate-600">{doctor.licenseNumber}</span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        {doctor.isActive ? (
                          <Badge variant="green">
                            <CheckCircle className="w-3 h-3" />
                            <span>Actif</span>
                          </Badge>
                        ) : (
                          <Badge variant="red">
                            <XCircle className="w-3 h-3" />
                            <span>Inactif</span>
                          </Badge>
                        )}
                        {doctor.isPrimary && (
                          <Badge variant="blue">
                            <span>Principal</span>
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      {doctor.lastLoginAt ? (
                        <div className="flex items-center gap-2 text-slate-600">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{new Date(doctor.lastLoginAt).toLocaleDateString('fr-FR')}</span>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-xs">Jamais connecté</span>
                      )}
                    </td>
                    <td className="px-5 py-4"><button onClick={() => { setEditing(doctor); setEditData({ firstName: doctor.firstName, lastName: doctor.lastName, title: (doctor as any).title || '', specialty: doctor.specialty, licenseNumber: doctor.licenseNumber, yearsOfExperience: String((doctor as any).yearsOfExperience ?? 0), consultationFee: String((doctor as any).consultationFee ?? 0), bio: (doctor as any).bio || '', address: (doctor as any).address || '', city: (doctor as any).city || '', region: (doctor as any).region || '', languages: ((doctor as any).languages || []).join(', '), profilePhotoUrl: (doctor as any).profilePhotoUrl || '', phone: doctor.phone, email: doctor.email }) }} className="btn-secondary"><Pencil size={14} />Modifier</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3 bg-slate-50 border-t border-slate-100">
            <p className="text-xs text-slate-500">
              {doctors.length} médecin{doctors.length > 1 ? 's' : ''} au total
            </p>
          </div>
        </div>
      )}
      {editing && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"><section className="card max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6"><div className="mb-5 flex justify-between"><div><h2 className="text-lg font-semibold">Modifier la fiche médecin</h2><p className="text-sm text-slate-500">Les coordonnées et informations mobiles restent dans la même fiche.</p></div><button onClick={() => setEditing(null)}><X /></button></div><div className="grid gap-4 sm:grid-cols-2">{[['title','Titre'],['firstName','Prénom'],['lastName','Nom'],['specialty','Spécialité'],['licenseNumber','Numéro de licence'],['yearsOfExperience','Années d’expérience'],['consultationFee','Tarif consultation'],['phone','Téléphone'],['email','Email'],['address','Adresse'],['city','Ville'],['region','Région'],['languages','Langues (séparées par des virgules)'],['profilePhotoUrl','URL photo']].map(([key,label]) => <label key={key} className="text-sm text-slate-600">{label}<input className="input mt-1" value={editData[key] ?? ''} onChange={(event) => setEditData((v) => ({ ...v, [key]: event.target.value }))} /></label>)}<label className="text-sm text-slate-600 sm:col-span-2">Biographie<textarea className="input mt-1 min-h-24" value={editData.bio ?? ''} onChange={(event) => setEditData((v) => ({ ...v, bio: event.target.value }))} /></label></div><div className="mt-5 flex justify-end gap-2"><button onClick={() => setEditing(null)} className="btn-secondary">Annuler</button><button onClick={() => void saveDoctor()} disabled={saving} className="btn-primary"><Save size={15} />{saving ? 'Enregistrement…' : 'Enregistrer'}</button></div></section></div>}
    </div>
  )
}
