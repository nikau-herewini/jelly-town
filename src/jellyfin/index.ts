// Jellyfin adapter entry point. The app imports only connect(); the returned
// Connection/Session objects expose domain contracts, never SDK DTOs or tokens.

export { connect } from './connection';
export type { ConnectOptions } from './connection';
export type { AuthRecord, AuthStore } from './storage';
