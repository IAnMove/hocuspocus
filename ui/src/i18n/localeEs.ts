// Every Spanish namespace. The app loads one language at start, the other afterwards.
import writingGuideEs from './locales/es/writingGuide.json'
import sceneFxEs from './locales/es/sceneFx.json'
import kineticTextEs from './locales/es/kineticText.json'
import scene3dEditorEs from './locales/es/scene3dEditor.json'
import workbenchEs from './locales/es/workbench.json'
import commonEs from './locales/es/common.json'
import navigationEs from './locales/es/navigation.json'
import settingsEs from './locales/es/settings.json'
import wizardEs from './locales/es/wizard.json'
import activityEs from './locales/es/activity.json'
import extraInfoEs from './locales/es/extraInfo.json'
import storyLabEs from './locales/es/storyLab.json'
import directorEs from './locales/es/director.json'
import seriesLabEs from './locales/es/seriesLab.json'
import videoEditorEs from './locales/es/videoEditor.json'
import workspacesEs from './locales/es/workspaces.json'
import styleSheetEs from './locales/es/styleSheet.json'
import projectsEs from './locales/es/projects.json'
import auditDevEs from './locales/es/auditDev.json'
import scene3dEs from './locales/es/scene3d.json'
import shellEs from './locales/es/shell.json'
import charactersEs from './locales/es/characters.json'
import comicsEs from './locales/es/comics.json'
import studioEs from './locales/es/studio.json'
import helpEs from './locales/es/help.json'
import productionShotsEs from './locales/es/productionShots.json'
import productionCatalogEs from './locales/es/productionCatalog.json'
import gameAssetsEs from './locales/es/gameAssets.json'

export default {
  sceneFx: sceneFxEs,
  common: commonEs,
  navigation: navigationEs,
  settings: settingsEs,
  wizard: wizardEs,
  activity: activityEs,
  extraInfo: extraInfoEs,
  storyLab: storyLabEs,
  director: directorEs,
  seriesLab: seriesLabEs,
  videoEditor: videoEditorEs,
  workspaces: workspacesEs,
  styleSheet: styleSheetEs,
  projects: projectsEs,
  auditDev: auditDevEs,
  scene3d: scene3dEs,
  scene3dEditor: scene3dEditorEs,
  workbench: workbenchEs,
  kineticText: kineticTextEs,
  shell: shellEs,
  characters: charactersEs,
  comics: comicsEs,
  studio: studioEs,
  help: helpEs,
  productionShots: productionShotsEs,
  productionCatalog: productionCatalogEs,
  gameAssets: gameAssetsEs,
  writingGuide: writingGuideEs,
} as const
