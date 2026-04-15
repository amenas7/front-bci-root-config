import { registerApplication, start, navigateToUrl } from "single-spa";
import {
  constructApplications,
  constructRoutes,
  constructLayoutEngine,
} from "single-spa-layout";
import microfrontendLayout from "./microfrontend-layout.html";

const routes = constructRoutes(microfrontendLayout);
const applications = constructApplications({
  routes,
  loadApp({ name }) {
    return import(/* webpackIgnore: true */ name);
  },
});
const layoutEngine = constructLayoutEngine({ routes, applications });

applications.forEach(registerApplication);
layoutEngine.activate();
start();

// Redirige rutas desconocidas al MFE dashboard-widget para que Angular
// resuelva el wildcard (**) y muestre la página 404.
// Excluye "/" porque el layout ya tiene un <redirect from="/" to="/dashboard">.
window.addEventListener("single-spa:routing-event", () => {
  const path = window.location.pathname;
  if (path !== "/" && !path.startsWith("/dashboard")) {
    navigateToUrl("/dashboard" + path);
  }
});
