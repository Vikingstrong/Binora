export type DashboardRole = "OWNER" | "ADMIN";
export type DashboardRoute = {
  section:
    | "companies"
    | "company"
    | "projects"
    | "project"
    | "users"
    | "settings"
    | "new-company"
    | "new-project";
  tab?: "overview" | "photos" | "projects" | "admins" | "buildings";
  companyId?: string;
  projectId?: string;
};
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseDashboardRoute(
  role: DashboardRole,
  path: string[],
): DashboardRoute | null {
  if (role === "OWNER") {
    if (path.length === 1 && ["users", "settings"].includes(path[0]))
      return { section: path[0] as "users" | "settings" };
    if (path[0] !== "companies") return null;
    if (path.length === 1) return { section: "companies" };
    if (path.length === 2 && path[1] === "new")
      return { section: "new-company" };
    if (!uuid.test(path[1])) return null;
    const companyId = path[1];
    if (path.length === 2)
      return { section: "company", tab: "overview", companyId };
    if (path.length === 3 && ["photos", "projects", "admins"].includes(path[2]))
      return {
        section: "company",
        tab: path[2] as "photos" | "projects" | "admins",
        companyId,
      };
    if (path[2] !== "projects") return null;
    if (path.length === 4 && path[3] === "new")
      return { section: "new-project", companyId };
    if (!uuid.test(path[3])) return null;
    if (path.length === 4)
      return {
        section: "project",
        tab: "overview",
        companyId,
        projectId: path[3],
      };
    if (path.length === 5 && ["photos", "buildings"].includes(path[4]))
      return {
        section: "project",
        tab: path[4] as "photos" | "buildings",
        companyId,
        projectId: path[3],
      };
  } else {
    if (path[0] === "company" && path.length === 1)
      return { section: "company", tab: "overview" };
    if (path[0] === "company" && path.length === 2 && path[1] === "photos")
      return { section: "company", tab: "photos" };
    if (path[0] === "projects" && path.length === 1)
      return { section: "projects" };
    if (path[0] === "projects" && uuid.test(path[1])) {
      if (path.length === 2)
        return { section: "project", tab: "overview", projectId: path[1] };
      if (path.length === 3 && ["photos", "buildings"].includes(path[2]))
        return {
          section: "project",
          tab: path[2] as "photos" | "buildings",
          projectId: path[1],
        };
    }
  }
  return null;
}
export function legacyDashboardDestination(
  role: DashboardRole,
  params: Record<string, string | string[] | undefined>,
) {
  const company =
    typeof params.company === "string" && uuid.test(params.company)
      ? params.company
      : null;
  const project =
    typeof params.project === "string" && uuid.test(params.project)
      ? params.project
      : null;
  if (role === "OWNER")
    return company
      ? `/owner/companies/${company}${project ? `/projects/${project}` : ""}`
      : "/owner/companies";
  return project
    ? `/admin/projects/${project}${params.edit === "project" ? "/photos" : "/buildings"}`
    : "/admin/company";
}
