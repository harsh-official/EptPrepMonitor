// SPA Router for EPT Preparation Monitor
class Router {
  constructor() {
    this.routes = {};
    this.currentRoute = null;
    window.addEventListener('hashchange', () => this.handleRoute());
  }

  addRoute(path, handler) {
    this.routes[path] = handler;
    return this;
  }

  navigate(path) {
    window.location.hash = path;
  }

  handleRoute() {
    const hash = window.location.hash.slice(1) || '/login';
    const route = Object.keys(this.routes).find(r => {
      if (r.includes(':')) {
        const regex = new RegExp('^' + r.replace(/:[^/]+/g, '([^/]+)') + '$');
        return regex.test(hash);
      }
      return r === hash;
    });

    if (route && this.routes[route]) {
      this.currentRoute = route;
      // Extract params if any
      const params = {};
      if (route.includes(':')) {
        const routeParts = route.split('/');
        const hashParts = hash.split('/');
        routeParts.forEach((part, i) => {
          if (part.startsWith(':')) {
            params[part.slice(1)] = hashParts[i];
          }
        });
      }
      this.routes[route](params);
    } else {
      this.navigate('/login');
    }
  }

  start() {
    this.handleRoute();
  }
}

export const router = new Router();
