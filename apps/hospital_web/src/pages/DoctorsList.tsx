import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserPlus, Stethoscope, Clock, CheckCircle, XCircle, Pencil, Download, Save, X } from 'lucide-react'
import { adminApi, doctorsApi, institutionsApi, type AdminDoctor, type Institution } from '../services/api'
import { PageHeader, PageLoader, ErrorBanner, Avatar, Badge } from '../components/ui'
import { medicalSpecialties } from '../constants/medicalSpecialties'

interface Doctor extends AdminDoctor {
  fullName: string
  phone: string
  email: string
  isActive: boolean
  lastLoginAt: string | null
  role: string
  isPrimary: boolean
}

function summarizeProfileValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((entry) => {
      if (typeof entry === 'string') return entry
      if (entry && typeof entry === 'object') {
        const record = entry as Record<string, unknown>
        return String(record.name ?? record.title ?? record.degree ?? record.institution ?? '')
      }
      return ''
    }).filter(Boolean).join(', ') || `${value.length} élément(s)`
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return String(record.name ?? record.title ?? record.degree ?? Object.keys(record).slice(0, 3).join(', '))
  }
  return typeof value === 'string' ? value : ''
}

export default function DoctorsList() {
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Doctor | null>(null)
  const [saving, setSaving] = useState(false)
  const [editData, setEditData] = useState<Record<string, string>>({})
  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [filter, setFilter] = useState<'all' | 'mobile' | 'pending'>('all')
  const [mobileDoctorIds, setMobileDoctorIds] = useState<string[]>([])
  const [directoryMismatch, setDirectoryMismatch] = useState(false)
  const isSystemAdmin = ['admin', 'superadmin'].includes((() => { try { return JSON.parse(localStorage.getItem('tosumo_user') ?? '{}').role } catch { return '' } })())

  useEffect(() => {
    void loadDoctors()
    void institutionsApi.list().then(setInstitutions).catch(() => {})
  }, [])

  const loadDoctors = async () => {
    try {
      const [data, mobileDirectory] = await Promise.all([
        adminApi.doctors(),
        doctorsApi.list({ limit: 500 }),
      ])
      const mapped = data.map((doctor) => ({
        ...doctor,
        fullName: `${doctor.firstName} ${doctor.lastName}`.trim(),
        phone: doctor.user?.phone ?? '',
        email: doctor.user?.email ?? '',
        isActive: doctor.user?.isActive ?? false,
        lastLoginAt: doctor.user?.lastLoginAt ?? null,
        role: 'Médecin',
        isPrimary: Boolean(doctor.institutions?.some((link) => link.isPrimary)),
      }))
      const mobileIds = mobileDirectory.map((doctor) => doctor.id)
      const backofficeMobileIds = mapped
        .filter((doctor) => doctor.isVerified && doctor.isActive)
        .map((doctor) => doctor.id)
      setDoctors(mapped)
      setMobileDoctorIds(mobileIds)
      setDirectoryMismatch(
        mobileIds.length !== backofficeMobileIds.length ||
        mobileIds.some((id) => !backofficeMobileIds.includes(id)),
      )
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
      const parseJson = (value: string | undefined) => {
        if (!value?.trim()) return undefined
        return JSON.parse(value)
      }
      await adminApi.updateDoctor(editing.id, {
        ...editData,
        yearsOfExperience: Number(editData.yearsOfExperience || 0),
        consultationFee: Number(editData.consultationFee || 0),
        languages: (editData.languages ?? '').split(',').map((v) => v.trim()).filter(Boolean),
        isAvailable: editData.isAvailable === 'true',
        education: parseJson(editData.education),
        certifications: parseJson(editData.certifications),
        documents: parseJson(editData.documents),
      })
      await loadDoctors(); setEditing(null)
    } catch (err: any) { setError(err instanceof SyntaxError ? 'Les champs Formation, Certifications et Documents doivent contenir un JSON valide.' : err.response?.data?.message || 'La fiche médecin n’a pas pu être mise à jour.') }
    finally { setSaving(false) }
  }

  const visibleDoctors = doctors.filter((doctor) => {
    if (filter === 'mobile') return doctor.isVerified && doctor.isActive
    if (filter === 'pending') return !doctor.isVerified
    return true
  })

  function openEditor(doctor: Doctor) {
    const primaryInstitution = doctor.institutions?.find((link) => link.isPrimary)?.institutionId
      ?? doctor.institutions?.[0]?.institutionId
      ?? ''
    setEditing(doctor)
    setEditData({
      title: doctor.title ?? '', firstName: doctor.firstName, lastName: doctor.lastName,
      specialty: doctor.specialty, licenseNumber: doctor.licenseNumber,
      yearsOfExperience: String(doctor.yearsOfExperience ?? 0),
      consultationFee: String(doctor.consultationFee ?? 0),
      bio: doctor.bio ?? '', address: doctor.address ?? '', city: doctor.city ?? '',
      region: doctor.region ?? '', languages: (doctor.languages ?? []).join(', '),
      profilePhotoUrl: doctor.profilePhotoUrl ?? '', phone: doctor.phone, email: doctor.email,
      education: doctor.education == null ? '' : JSON.stringify(doctor.education, null, 2),
      certifications: doctor.certifications == null ? '' : JSON.stringify(doctor.certifications, null, 2),
      documents: doctor.documents == null ? '' : JSON.stringify(doctor.documents, null, 2),
      institutionId: primaryInstitution, isAvailable: String(doctor.isAvailable ?? true),
    })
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

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les médecins">
          {([['all', `Tous (${doctors.length})`], ['mobile', `Visibles dans l’application (${mobileDoctorIds.length})`], ['pending', `À vérifier (${doctors.filter((doctor) => !doctor.isVerified).length})`]] as const).map(([key, label]) => (
            <button key={key} onClick={() => setFilter(key)} className={filter === key ? 'rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white' : 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600'}>{label}</button>
          ))}
        </div>
        {directoryMismatch && <p className="text-sm text-amber-800">Les identifiants des médecins visibles sur mobile diffèrent du filtre vérifié et actif du backoffice. Contrôlez l’API et la base utilisés par l’application mobile.</p>}
      </div>

      {visibleDoctors.length === 0 ? (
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
                  <th className="px-5 py-3 font-medium">Localisation / structure</th>
                  <th className="px-5 py-3 font-medium">Expérience / note / tarif</th>
                  <th className="px-5 py-3 font-medium">Profil mobile</th>
                  <th className="px-5 py-3 font-medium">N° Licence</th>
                  <th className="px-5 py-3 font-medium">Statut</th>
                  <th className="px-5 py-3 font-medium">Dernière connexion</th>
                  <th className="px-5 py-3 font-medium">Fiche</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {visibleDoctors.map((doctor) => (
                  <tr key={doctor.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <Avatar src={doctor.profilePhotoUrl ?? undefined} name={doctor.fullName} size="sm" />
                        <div>
                          <p className="font-medium text-slate-900">{doctor.title || 'Dr'} {doctor.fullName}</p>
                          <p className="text-xs text-slate-500">{doctor.role}{doctor.isVerified && doctor.isActive ? ' · Visible mobile' : ''}</p>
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
                    <td className="px-5 py-4 text-slate-600">{[doctor.city, doctor.region, doctor.institutions?.find((link) => link.isPrimary)?.institution?.name ?? doctor.institutions?.[0]?.institution?.name].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-5 py-4 text-slate-600"><div>{doctor.yearsOfExperience ?? 0} an(s) · ★ {Number(doctor.averageRating ?? 0).toFixed(1)} ({doctor.totalRatings ?? 0})</div><div className="text-xs">{Number(doctor.consultationFee ?? 0).toLocaleString('fr-FR')} FCFA</div></td>
                    <td className="max-w-xs px-5 py-4 text-slate-600"><div>Langues : {doctor.languages?.length ? doctor.languages.join(', ') : '—'}</div><p className="mt-1 line-clamp-2 text-xs text-slate-500">{doctor.bio || 'Biographie non renseignée'}</p><p className="mt-1 line-clamp-2 text-[11px] text-slate-500">Formation : {summarizeProfileValue(doctor.education) || '—'}</p><p className="line-clamp-2 text-[11px] text-slate-500">Certifications : {summarizeProfileValue(doctor.certifications) || '—'}</p><p className="line-clamp-2 text-[11px] text-slate-500">Documents : {summarizeProfileValue(doctor.documents) || '—'}</p></td>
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
                        {!doctor.isVerified && <Badge variant="yellow">À vérifier</Badge>}
                        <Badge variant={doctor.isAvailable ? 'green' : 'gray'}>{doctor.isAvailable ? 'Disponible' : 'Indisponible'}</Badge>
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
                    <td className="px-5 py-4"><button onClick={() => openEditor(doctor)} className="btn-secondary"><Pencil size={14} />Modifier</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3 bg-slate-50 border-t border-slate-100">
            <p className="text-xs text-slate-500">
              {visibleDoctors.length} affiché(s) sur {doctors.length} dossier(s) · {mobileDoctorIds.length} médecin(s) servis par le même endpoint que l’application mobile
            </p>
          </div>
        </div>
      )}
      {editing && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
        <section className="card max-h-[90vh] w-full max-w-4xl overflow-y-auto p-6">
          <div className="mb-5 flex justify-between"><div><h2 className="text-lg font-semibold">Modifier la fiche médecin</h2><p className="text-sm text-slate-500">Les informations enregistrées dans l’application mobile sont modifiables ici.</p></div><button type="button" onClick={() => setEditing(null)} aria-label="Fermer"><X /></button></div>
          <div className="grid gap-4 sm:grid-cols-2">
            {([['title','Titre'],['firstName','Prénom'],['lastName','Nom'],['specialty','Spécialité'],['licenseNumber','Numéro de licence'],['yearsOfExperience','Années d’expérience'],['consultationFee','Tarif consultation (FCFA)'],['phone','Téléphone'],['email','Email'],['address','Adresse'],['city','Ville'],['region','Région'],['languages','Langues (séparées par des virgules)'],['profilePhotoUrl','URL de la photo']] as const).map(([key,label]) => <label key={key} className="text-sm text-slate-600">{label}{key === 'specialty' ? <select className="input mt-1" value={editData[key] ?? ''} onChange={(event) => setEditData((v) => ({ ...v, [key]: event.target.value }))}><option value="">Choisir</option>{medicalSpecialties.map((specialty) => <option key={specialty} value={specialty}>{specialty}</option>)}</select> : <input className="input mt-1" value={editData[key] ?? ''} onChange={(event) => setEditData((v) => ({ ...v, [key]: event.target.value }))} />}</label>)}
            <label className="text-sm text-slate-600">Établissement principal<select className="input mt-1" value={editData.institutionId ?? ''} onChange={(event) => setEditData((v) => ({ ...v, institutionId: event.target.value }))}><option value="">Conserver l’affectation actuelle</option>{institutions.map((institution) => <option key={institution.id} value={institution.id}>{institution.name}</option>)}</select></label>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={editData.isAvailable === 'true'} onChange={(event) => setEditData((v) => ({ ...v, isAvailable: String(event.target.checked) }))} />Disponible dans l’application mobile</label>
            <label className="text-sm text-slate-600 sm:col-span-2">Biographie<textarea className="input mt-1 min-h-24" value={editData.bio ?? ''} onChange={(event) => setEditData((v) => ({ ...v, bio: event.target.value }))} /></label>
            {([['education','Formation'],['certifications','Certifications'],['documents','Documents']] as const).map(([key,label]) => <label key={key} className="text-sm text-slate-600">{label} (JSON)<textarea className="input mt-1 min-h-28 font-mono text-xs" placeholder={'[{"name":"..."}]'} value={editData[key] ?? ''} onChange={(event) => setEditData((v) => ({ ...v, [key]: event.target.value }))} /></label>)}
          </div>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setEditing(null)} className="btn-secondary">Annuler</button><button type="button" onClick={() => void saveDoctor()} disabled={saving} className="btn-primary"><Save size={15} />{saving ? 'Enregistrement…' : 'Enregistrer'}</button></div>
        </section>
      </div>}
    </div>
  )
}
