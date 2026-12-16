// Data Access Layer - Barrel Exports
// All database operations are centralized here.
// Routes and pages should import from this layer instead of using prisma directly.

export { ValidationError, NotFoundError } from "./errors";

// --- Admin entities ---
export {
  getCachedGenders,
  getActiveGenders,
  createGender,
} from "./genders";

export {
  getCachedPlatforms,
  getAllPlatformsWithCounts,
  getActivePlatforms,
  createPlatform,
  updatePlatform,
  deletePlatform,
} from "./platforms";

export {
  getCachedServiceTypes,
  getAllServiceTypesWithCounts,
  createServiceType,
  updateServiceType,
  deleteServiceType,
} from "./service-types";

export {
  getCachedReachRanges,
  getAllReachRanges,
  createReachRange,
  updateReachRange,
  patchReachRange,
  deleteReachRange,
} from "./reach-ranges";

export {
  getCachedCountries,
  getCachedDepartments,
  getCachedCities,
  getAllCountriesWithCounts,
  createCountry,
  patchCountry,
  updateCountry,
  deleteCountry,
  getAllDepartmentsWithCountries,
  createDepartment,
  patchDepartment,
  updateDepartment,
  deleteDepartment,
  getAllCitiesWithDepartments,
  createCity,
  patchCity,
  updateCity,
  deleteCity,
} from "./locations";

export {
  getCachedCategories,
  getActiveCategories,
  getCategoryById,
  getCategoriesPaginated,
  createCategory,
  updateCategory,
  deleteCategory,
} from "./categories";

// --- Users ---
export {
  getUserEmailById,
  getAllUsersForAdmin,
  createUserAdmin,
  updateUser,
  deleteUser,
} from "./users";

// --- Clients ---
export {
  getClientsWithContacts,
  getClientsPaginated,
  getClientsForPage,
  getClientById,
  getClientForEdit,
  createClient,
  updateClient,
  createOrUpdateContactAccess,
  deleteContactAccess,
  accesoDeContacto,
  loginClient,
} from "./clients";

// --- Profiles ---
export {
  getCachedProfiles,
  getCachedProfile,
  getAllProfilesForEditor,
  getProfilesPaginated,
  getProfilesAll,
  getProfileById,
  getProfileForEdit,
  getProfileCount,
  createProfile,
  updateProfile,
  deleteProfile,
  getProfileWithSocialAccounts,
  updateSocialAccountMetrics,
  refetchProfile,
} from "./profiles";
export type { ProfileWithRelations, ProfileFilters } from "./profiles";

// --- Campaigns ---
export {
  getCampaignsPaginated,
  getCampaignById,
  getCampaignsForPage,
  getCampaignDetail,
  getCampaignForEdit,
  getDashboardCampaigns,
  createCampaign,
  updateCampaign,
  transitionCampaignStatus,
  regenerateApprovalToken,
  getCampaignResultsForClient,
} from "./campaigns";

// --- Campaign Profiles ---
export {
  getCampaignProfiles,
  setCampaignProfiles,
  removeCampaignProfiles,
  agregarInfluencerACampana,
  aprobarInfluencerDeCampana,
  influencersPendientesDeAprobacion,
  cambiarPrecioDeFormato,
} from "./campaign-profiles";

// --- Entregas de contenido y participacion ---
export {
  getEntregasDeCampana,
  registrarEntrega,
  actualizarEntrega,
  eliminarEntrega,
  fijarFechaLimite,
  fijarFechaLimiteDeCampana,
  retirarInfluencer,
  reactivarInfluencer,
  devolverInfluencerRechazado,
  entregasPendientesDeCampana,
  formatosHistoricosDeInfluencer,
} from "./entregas";

// --- Metricas del contenido entregado ---
export {
  entregasParaRefrescar,
  refrescarMetricas,
  refrescarMetricasDeCampana,
  historicoDeCampana,
  DIAS_DE_SEGUIMIENTO,
} from "./metricas";

// --- Consumo de Apify ---
export {
  registrarConsumos,
  conConsumoApify,
  saldoApify,
  gastoApifyDeCampana,
  type ContextoConsumo,
  type GastoApifyDeCampana,
} from "./consumo-apify";

// --- Informe de resultados ---
export {
  datosDelInforme,
  analisisGuardado,
  guardarAnalisis,
} from "./informes";

// --- Campaign Approval ---
export {
  getApprovalData,
  saveApprovalDecisions,
  submitApproval,
  getRejectedProfileDetails,
} from "./campaign-approval";

export {
  crearEnlaceDeAcceso,
  enlacesDeAccesoDeContacto,
  revocarEnlaceDeAcceso,
  abrirEnlaceDeAcceso,
  sesionClienteVigente,
} from "./acceso-directo-cliente";
