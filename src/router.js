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

  async handleRoute() {
    const hash = window.location.hash.slice(1) || '/home';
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
      try {
        await this.routes[route](params);
      } catch (err) {
        console.error(`Route handler error for ${route}:`, err);
      }
    } else {
      this.navigate('/home');
    }
  }

  start() {
    this.handleRoute();
  }
}

export const router = new Router();
