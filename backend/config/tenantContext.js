import { AsyncLocalStorage } from "async_hooks";

export const tenantContext = new AsyncLocalStorage();

export function runWithTenantContext(context, callback) {
    return tenantContext.run(context || null, callback);
}

export function getTenantContext() {
    return tenantContext.getStore() || null;
}
