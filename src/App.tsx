import { useCallback, useEffect, useRef, useState } from 'react'
import { AppHeader } from './components/AppHeader'
import { CreateWizard } from './components/CreateWizard'
import { EditorScreen } from './components/EditorScreen'
import { FormatPicker } from './components/FormatPicker'
import { HomePage } from './components/HomePage'
import { MaterialsPage } from './components/MaterialsPage'
import { Sidebar, type Section } from './components/Sidebar'
import { SimplePage } from './components/SimplePage'
import { database } from './materials/database'
import type { WorksheetMaterial } from './materials/types'
import './App.css'

const sections: Record<Exclude<Section, 'home' | 'materials'>, { title: string; description: string }> = {
  templates: { title: 'Шаблоны', description: 'Готовые основы для уроков появятся здесь. Раздел пока готовится к запуску.' },
  import: { title: 'Импорт PDF', description: 'Импорт и преобразование PDF пока в разработке. Ваши файлы пока не загружаются.' },
}

type WorkspaceMode = 'app' | 'wizard' | 'editor'

function App() {
  const [activeSection, setActiveSection] = useState<Section>('home')
  const [mode, setMode] = useState<WorkspaceMode>('app')
  const [isFormatPickerOpen, setIsFormatPickerOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [materials, setMaterials] = useState<WorksheetMaterial[]>([])
  const [currentMaterial, setCurrentMaterial] = useState<WorksheetMaterial | null>(null)
  const [storageError, setStorageError] = useState('')
  const [wizardError, setWizardError] = useState('')
  const returnSection = useRef<Section>('home')

  const refreshMaterials = useCallback(async () => {
    try { setMaterials(await database.materials.orderBy('updatedAt').reverse().toArray()); setStorageError('') }
    catch { setStorageError('Не удалось прочитать материалы из хранилища браузера.') }
  }, [])

  useEffect(() => {
    let active = true
    void database.materials.orderBy('updatedAt').reverse().toArray().then((items) => {
      if (active) { setMaterials(items); setStorageError('') }
    }).catch(() => {
      if (active) setStorageError('Не удалось прочитать материалы из хранилища браузера.')
    })
    return () => { active = false }
  }, [])

  const openFormatPicker = () => { returnSection.current = activeSection; setIsFormatPickerOpen(true) }
  const openWorksheetWizard = () => { returnSection.current = activeSection; setIsFormatPickerOpen(false); setWizardError(''); setMode('wizard') }
  const createMaterial = async (material: WorksheetMaterial) => {
    try {
      await database.materials.add(material)
      setCurrentMaterial(material); setWizardError(''); setIsFormatPickerOpen(false); setMode('editor')
      await refreshMaterials()
    } catch { setWizardError('Не удалось создать рабочий лист в локальном хранилище. Проверьте свободное место браузера и попробуйте ещё раз.') }
  }
  const persistMaterial = async (material: WorksheetMaterial) => {
    try { await database.materials.put(material); setMaterials((current) => [material, ...current.filter((item) => item.id !== material.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); setStorageError('') }
    catch (error) { setStorageError(error instanceof Error ? error.message : 'Локальное сохранение недоступно.'); throw error }
  }
  const deleteMaterial = async (materialId: string) => {
    try {
      await database.materials.delete(materialId)
      setMaterials((current) => current.filter((material) => material.id !== materialId))
      setStorageError('')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось удалить материал из локального хранилища.'
      setStorageError(message)
      throw error
    }
  }
  const openMaterial = (material: WorksheetMaterial) => { returnSection.current = activeSection; setCurrentMaterial(material); setMode('editor') }
  const exitEditor = () => { setMode('app'); setActiveSection(returnSection.current); void refreshMaterials() }

  if (mode === 'editor' && currentMaterial) return <EditorScreen key={currentMaterial.id} initialMaterial={currentMaterial} onPersist={persistMaterial} onExit={exitEditor}/>

  return (
    <div className="app-shell">
      <Sidebar activeSection={activeSection} onNavigate={setActiveSection}/>
      <div className="app-main">
        <AppHeader search={search} onSearchChange={setSearch}/>
        {activeSection === 'home' ? <HomePage search={search} materials={materials} onCreate={openFormatPicker} onCreateWorksheet={openWorksheetWizard} onTemplates={() => setActiveSection('templates')} onOpenMaterial={openMaterial}/> : activeSection === 'materials' ? <MaterialsPage materials={materials} onCreate={openFormatPicker} onOpen={openMaterial} onDelete={deleteMaterial} loadError={storageError}/> : <SimplePage {...sections[activeSection]}/>}
      </div>
      {isFormatPickerOpen && <FormatPicker onClose={() => setIsFormatPickerOpen(false)} onSelectWorksheet={openWorksheetWizard}/>}
      {mode === 'wizard' && <CreateWizard onCancel={() => { setMode('app'); setActiveSection(returnSection.current) }} onCreate={createMaterial} error={wizardError}/>}
    </div>
  )
}

export default App
