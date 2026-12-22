import { ActivityEditor } from './components/ActivityEditor'
import { CardSetEditor } from './components/CardSetEditor'
import { Student } from './components/Player'
import { createActivity } from './materials/activity'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppHeader } from './components/AppHeader'
import { CreateWizard } from './components/CreateWizard'
import { EditorScreen } from './components/EditorScreen'
import { FormatPicker } from './components/FormatPicker'
import { HomePage } from './components/HomePage'
import { LandingPage } from './components/LandingPage'
import { GlobalSearch } from './components/GlobalSearch'
import { LibraryPreview, type PreviewTarget } from './components/LibraryPreview'
import { MaterialsPage } from './components/MaterialsPage'
import { Sidebar, type Section } from './components/Sidebar'
import { SimplePage } from './components/SimplePage'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { Login, Profile } from './components/Account'
import { ForgotPassword, ResetPassword } from './components/PasswordRecovery'
import * as cloud from './materials/cloud'
import { copyMaterial } from './materials/library'
import { duplicate } from './materials/templates'
import { useLibrary } from './materials/useLibrary'
import type { SearchTarget } from './materials/search'
import { cleanUnusedCovers, CoverUrls, saveCover } from './materials/covers'
import type { Material } from './materials/activity'
import './App.css'
import './components/Controls.css'

const sections = {
  import: { title: 'Импорт PDF', description: 'Импорт и преобразование PDF пока в разработке. Ваши файлы пока не загружаются.' },
}

type WorkspaceMode = 'app' | 'wizard' | 'editor'

const openedRecoveryLink = new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery'

function authSessionId(session: Session | null) {
  const payload = session?.access_token.split('.')[1]
  if (!payload) return
  try {
    const { session_id } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    if (typeof session_id === 'string') return session_id
  } catch { return undefined }
}

function App() {
  const [user, setUser] = useState<User | null>()
  const [recoverySession, setRecoverySession] = useState(false)
  const path = location.pathname.replace(/\/+$/, '') || '/'
  const token = new URLSearchParams(location.search).get('activity')
  const isAuthPage = path === '/login' || path === '/register'
  const resetPage = path === '/reset-password' || openedRecoveryLink
  const forgotPage = path === '/forgot-password'
  const redirect = supabase && token === null && path !== '/' && !resetPage && !forgotPage && user !== undefined
    ? isAuthPage && user ? '/studio' : !isAuthPage && !user ? '/login' : null
    : null

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if ((openedRecoveryLink || location.pathname.replace(/\/+$/, '') === '/reset-password') &&
        !new URLSearchParams(location.search).has('activity')) {
        const sessionId = authSessionId(session)
        // Supabase only clears the recovery fragment after verifying its session.
        const initializedRecovery = event === 'INITIAL_SESSION' && openedRecoveryLink && !location.hash
        if (session && (event === 'PASSWORD_RECOVERY' || initializedRecovery)) {
          // Keep the recovery screen on refresh, tied to this session without storing tokens.
          history.replaceState({ ...history.state, recoverySessionId: sessionId }, '', '/reset-password')
          setRecoverySession(true)
        } else {
          setRecoverySession(Boolean(sessionId && history.state?.recoverySessionId === sessionId))
        }
      }
      setUser(session?.user ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (redirect) location.replace(redirect)
  }, [redirect])

  if (token === null && path === '/' && !resetPage) return <LandingPage signedIn={Boolean(user)}/>
  if (!supabase) return <main className="account-shell">Проверьте URL и публичный ключ Supabase в .env.local и перезапустите приложение.</main>
  if (token !== null) return <Student token={token}/>
  if (resetPage) {
    return <ResetPassword status={recoverySession ? 'ready' : user === undefined ? 'loading' : 'invalid'}/>
  }
  if (forgotPage) return <ForgotPassword/>
  if (user === undefined || redirect) return <main className="account-shell" role="status"><span className="loading-state">Проверяем вход…</span></main>
  return user ? <Workspace key={user.id} user={user}/> : <Login signup={path === '/register'}/>
}

function Workspace({ user }: { user: User }) {
  const owner = user.id
  const [activeSection, setActiveSection] = useState<Section>('home')
  const [mode, setMode] = useState<WorkspaceMode>('app')
  const [isFormatPickerOpen, setIsFormatPickerOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [preview, setPreview] = useState<PreviewTarget>()
  const [libraryRequested, setLibraryRequested] = useState(false)
  const requestLibrary = useCallback(() => setLibraryRequested(true), [])
  const library = useLibrary(owner, libraryRequested)
  const [materials, setMaterials] = useState<Material[]>([])
  const [covers, setCovers] = useState(new Map<string, string>())
  const [coverUrls] = useState(() => new CoverUrls(owner))
  const [currentMaterial, setCurrentMaterial] = useState<Material | null>(null)
  const [storageError, setStorageError] = useState('')
  const [wizardError, setWizardError] = useState('')
  const returnSection = useRef<Section>('home')

  const [loading, setLoading] = useState(true)
  const [local, setLocal] = useState<string[]>([])
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  const queue = useRef(Promise.resolve())
  const creating = useRef(false)

  useEffect(() => {
    let active = true
    void cloud.listMaterials(owner).then(({ docs, imported, covers: paths }) => {
      if (!active) return
      setMaterials(docs)
      setCovers(paths)
      void cleanUnusedCovers(owner).catch(() => {})
      const restored = docs.find(doc => doc.id === sessionStorage.getItem('editor:'+owner))
      if (restored && restored.type !== 'worksheet') {
        returnSection.current = 'materials'
        setCurrentMaterial(restored)
        setMode('editor')
      }
      setStorageError('')
      void cloud.pendingLocal(imported).then(keys => { if (active) setLocal(keys) })
        .catch(() => { if (active) setNotice('Не удалось проверить локальное хранилище.') })
    }).catch(() => {
      if (active) setStorageError('Не удалось загрузить материалы. Проверьте соединение и настройки базы.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [owner, retry])

  async function importDocuments() {
    setLoading(true)
    try {
      await cloud.importLocal(owner, local)
      const { docs, covers: paths } = await cloud.listMaterials(owner)
      setMaterials(docs)
      setCovers(paths)
      setStorageError('')
      setLocal([])
      setNotice('Импорт завершён. Ранее импортированные листы пропущены. Локальные оригиналы сохранены.')
    } catch { setNotice('Импорт не завершён. Повторите попытку, уже перенесённые листы сохранятся.') }
    finally { setLoading(false) }
  }

  const openFormatPicker = () => { returnSection.current = activeSection; setIsFormatPickerOpen(true) }
  const openWorksheetWizard = () => { returnSection.current = activeSection; setIsFormatPickerOpen(false); setWizardError(''); setMode('wizard') }
  const createMaterial = async (material: Material) => {
    if (creating.current) return
    creating.current = true
    try {
      await cloud.createMaterial(owner, material)
      setMaterials(current => [material, ...current])
      setCurrentMaterial(material); setWizardError(''); setIsFormatPickerOpen(false); setMode('editor')
    } catch {
      if (mode !== 'wizard') {
        setIsFormatPickerOpen(false)
        setNotice('Не удалось создать материал. Проверьте подключение и миграцию базы.')
        return
      }
      setWizardError('Не удалось создать лист в облаке. Проверьте соединение и повторите попытку.')
    } finally {
      creating.current = false
    }
  }

  const choose = (type: Material['type']) => {
    returnSection.current = activeSection
    if (type === 'worksheet') openWorksheetWizard()
    else void createMaterial(createActivity(type))
  }
  const rememberCover = (id: string, path: string | null) => {
    setCovers(current => {
      const next = new Map(current)
      if (path) next.set(id, path)
      else next.delete(id)
      return next
    })
  }
  const openCopy = (material: Material, path?: string | null) => {
    setMaterials(current => [material, ...current])
    if (path) rememberCover(material.id, path)
    setCurrentMaterial(material)
    returnSection.current = 'materials'
    requestLibrary()
    setSearch('')
    setMode('editor')
  }
  const copySaved = async (id: string, revision?: string) => {
    const { content, cover_path } = await copyMaterial(owner, id, revision)
    setPreview(undefined)
    openCopy(content, cover_path)
  }
  const copyTemplate = async (doc: Material) => {
    const copy = duplicate(doc, true)
    await cloud.createMaterial(owner, copy)
    setPreview(undefined)
    openCopy(copy)
  }
  const navigate = (section: Section) => {
    if (section !== activeSection) setSearch('')
    if (section === 'materials' || section === 'library' || section === 'favorites') requestLibrary()
    setActiveSection(section)
  }
  const persistMaterial = (material: Material) => {
    const write = queue.current.then(async () => {
      await cloud.updateMaterial(owner, material)
      setMaterials(current => [material, ...current.filter(item => item.id !== material.id)])
    })
    queue.current = write.catch(() => {})
    return write
  }
  const deleteMaterial = async (materialId: string) => {
    try {
      await cloud.removeMaterial(owner, materialId)
      setMaterials(current => current.filter(item => item.id !== materialId))
      rememberCover(materialId, null)
      void cleanUnusedCovers(owner).catch(() => {})
    } catch { throw new Error('Не удалось удалить материал из облака. Повторите попытку.') }
  }
  const persistCover = (id: string, previous: string | null, blob: Blob | null) => {
    const write = queue.current.then(async () => {
      const path = await saveCover(owner, id, previous, blob)
      rememberCover(id, path)
      if (previous) coverUrls.invalidate(previous)
      void cleanUnusedCovers(owner).catch(() => {})
    })
    queue.current = write.catch(() => {})
    return write
  }
  const openMaterial = (material: Material) => { returnSection.current = activeSection; setCurrentMaterial(material); setMode('editor') }
  const exitEditor = (section = returnSection.current) => { setMode('app'); navigate(section); setCurrentMaterial(null) }
  const openSearchTarget = (target: SearchTarget) => {
    if (target.group === 'publication') setPreview({ publication: target.publication })
    else if (target.group === 'template') setPreview({ template: target.doc })
    else openMaterial(target.doc)
  }
  const retryMaterials = () => { setLoading(true); setRetry(value => value + 1) }

  useEffect(() => {
    if (loading || storageError) return
    if (currentMaterial && currentMaterial.type !== 'worksheet') sessionStorage.setItem('editor:'+owner,currentMaterial.id)
    else sessionStorage.removeItem('editor:'+owner)
  }, [currentMaterial,owner,loading,storageError])

  if (mode === 'editor' && currentMaterial) {
    if (currentMaterial.type === 'cards') return <CardSetEditor key={currentMaterial.id}
      initial={currentMaterial} owner={owner} onPersist={persistMaterial} onExit={exitEditor} onLibrary={() => exitEditor('library')}/>
    if (currentMaterial.type === 'worksheet') return <EditorScreen key={currentMaterial.id}
      initialMaterial={currentMaterial} onPersist={persistMaterial} onExit={exitEditor}/>
    return <ActivityEditor initial={currentMaterial} onPersist={persistMaterial} onExit={exitEditor}/>
  }

  return (
    <div className="app-shell">
      <Sidebar activeSection={activeSection} onNavigate={navigate}/>
      <div className="app-main">
        <AppHeader section={activeSection}>
          {activeSection !== 'import' && <GlobalSearch materials={materials} covers={covers} coverUrls={coverUrls}
            publications={library.publications} favorites={library.favorites} libraryStatus={library.status}
            materialsLoading={loading} materialsFailed={Boolean(storageError)} onLoadLibrary={requestLibrary}
            onRetry={() => {
              if (storageError) retryMaterials()
              if (library.status === 'error') library.refresh()
            }} onSelect={openSearchTarget}/>}
        </AppHeader>
        {activeSection === 'profile' ? <Profile user={user}/> : loading ? <p className="cloud-note loading-state" role="status">Загружаем материалы…</p> : <>
        {storageError && <div className="cloud-note" role="alert">{storageError} <button onClick={retryMaterials}>Повторить</button></div>}
        {local.length > 0 && <div className="cloud-note">В этом браузере есть локальные листы ({local.length}). Импортировать их в аккаунт {user.email}?
          <button onClick={importDocuments}>Импортировать</button><button onClick={() => setLocal([])}>Позже</button>
        </div>}
        {notice && <p className="cloud-note" role="status">{notice}</p>}
        {activeSection === 'home' ? <HomePage materials={materials} covers={covers} coverUrls={coverUrls} onCreate={openFormatPicker} onFormat={choose} onTemplates={() => navigate('templates')} onMaterials={() => navigate('materials')} onOpenMaterial={openMaterial}/> : activeSection === 'import' ? <SimplePage {...sections.import}/> :
          <MaterialsPage key={activeSection} section={activeSection} owner={owner} search={search}
            onSearchChange={setSearch} materials={materials} onCreate={openFormatPicker} onOpen={openMaterial}
            covers={covers} coverUrls={coverUrls} onCover={persistCover}
            library={library} onPreview={publication => setPreview({ publication })}
            onCopySaved={copySaved} onCopyTemplate={copyTemplate} onRename={persistMaterial} onDelete={deleteMaterial}/>}
        </>}
      </div>
      {isFormatPickerOpen && <FormatPicker onClose={() => setIsFormatPickerOpen(false)} onSelect={choose}/>}
      {mode === 'wizard' && <CreateWizard onCancel={() => { setMode('app'); setActiveSection(returnSection.current) }} onCreate={createMaterial} error={wizardError}/>}
      {preview && <LibraryPreview target={preview} onClose={() => setPreview(undefined)}
        onCopy={() => 'template' in preview ? copyTemplate(preview.template)
          : copySaved(preview.publication.material_id, preview.publication.revision)}/>}
    </div>
  )
}

export default App
