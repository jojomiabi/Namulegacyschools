/* Namu Legacy local Supabase compatibility client.
   Purpose: keep the website independent of runtime CDN/build-generated SDK files.
   It implements only the Supabase browser API surface used by this project. */
(function () {
  "use strict";

  function authHeaders(key, token, extra) {
    return Object.assign({
      "apikey": key,
      "Authorization": "Bearer " + (token || key),
      "Content-Type": "application/json"
    }, extra || {});
  }

  class QueryBuilder {
    constructor(client, table, schema) {
      this.client = client;
      this.table = table;
      this.schemaName = schema || "public";
      this.operation = "select";
      this.columns = "*";
      this.filters = [];
      this.ordering = null;
      this.limitValue = null;
      this.singleMode = null;
      this.payload = null;
    }

    select(columns = "*") { this.columns = columns; return this; }
    eq(column, value) { this.filters.push([column, "eq", value]); return this; }
    neq(column, value) { this.filters.push([column, "neq", value]); return this; }
    gt(column, value) { this.filters.push([column, "gt", value]); return this; }
    gte(column, value) { this.filters.push([column, "gte", value]); return this; }
    lt(column, value) { this.filters.push([column, "lt", value]); return this; }
    lte(column, value) { this.filters.push([column, "lte", value]); return this; }
    order(column, options = {}) {
      this.ordering = { column, ascending: options.ascending !== false, nullsFirst: options.nullsFirst };
      return this;
    }
    limit(value) { this.limitValue = value; return this; }
    single() { this.singleMode = "single"; return this; }
    maybeSingle() { this.singleMode = "maybe"; return this; }

    insert(payload) { this.operation = "insert"; this.payload = payload; return this; }
    update(payload) { this.operation = "update"; this.payload = payload; return this; }
    delete() { this.operation = "delete"; return this; }

    _baseUrl() {
      return this.client.url + "/rest/v1/" + encodeURIComponent(this.table);
    }

    _params(includeSelect = true) {
      const q = new URLSearchParams();
      if (includeSelect && this.operation !== "delete") q.set("select", this.columns);
      for (const [column, operator, value] of this.filters) {
        q.append(column, operator + "." + String(value));
      }
      if (this.ordering) {
        q.set("order", this.ordering.column + "." + (this.ordering.ascending ? "asc" : "desc"));
      }
      if (this.limitValue != null) q.set("limit", String(this.limitValue));
      return q;
    }

    async _execute() {
      const token = this.client._accessToken();
      let method = "GET";
      let url = this._baseUrl();
      let body;

      if (this.operation === "insert") {
        method = "POST";
        body = JSON.stringify(this.payload);
      } else if (this.operation === "update") {
        method = "PATCH";
        body = JSON.stringify(this.payload);
        url += "?" + this._params(true).toString();
      } else if (this.operation === "delete") {
        method = "DELETE";
        url += "?" + this._params(false).toString();
      } else {
        url += "?" + this._params(true).toString();
      }

      if (this.schemaName !== "public") {
        const headers = authHeaders(this.client.key, token, {
          "Accept-Profile": this.schemaName,
          "Content-Profile": this.schemaName
        });
        return this._request(url, method, headers, body);
      }

      const headers = authHeaders(this.client.key, token, {
        "Prefer": this.operation === "select" || this.operation === "delete"
          ? "return=representation"
          : "return=representation"
      });
      return this._request(url, method, headers, body);
    }

    async _request(url, method, headers, body) {
      try {
        const response = await fetch(url, { method, headers, body });
        const text = await response.text();
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (_) {}

        if (!response.ok) {
          return {
            data: null,
            error: {
              message: data?.message || data?.hint || data?.error_description || text || response.statusText,
              details: data?.details || null,
              hint: data?.hint || null,
              code: data?.code || String(response.status)
            }
          };
        }

        if (this.singleMode === "single") {
          if (!Array.isArray(data) || data.length !== 1) {
            return { data: null, error: { message: "Expected exactly one row." } };
          }
          data = data[0];
        } else if (this.singleMode === "maybe") {
          data = Array.isArray(data) ? (data[0] || null) : data;
        }

        return { data, error: null };
      } catch (error) {
        return { data: null, error: { message: error?.message || "Network request failed." } };
      }
    }

    then(resolve, reject) { return this._execute().then(resolve, reject); }
    catch(reject) { return this._execute().catch(reject); }
    finally(callback) { return this._execute().finally(callback); }
  }

  class AuthClient {
    constructor(client) { this.client = client; }

    async signInWithPassword({ email, password }) {
      try {
        const response = await fetch(
          this.client.url + "/auth/v1/token?grant_type=password",
          {
            method: "POST",
            headers: authHeaders(this.client.key),
            body: JSON.stringify({ email, password })
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          return {
            data: { user: null, session: null },
            error: { message: data.error_description || data.msg || data.message || "Sign in failed." }
          };
        }
        this.client._saveSession(data);
        return { data: { user: data.user || null, session: data }, error: null };
      } catch (error) {
        return { data: { user: null, session: null }, error: { message: error.message || "Unable to connect to Supabase." } };
      }
    }

    async getUser() {
      const token = this.client._accessToken();
      if (!token) return { data: { user: null }, error: null };

      let response;
      try {
        response = await fetch(this.client.url + "/auth/v1/user", {
          headers: authHeaders(this.client.key, token)
        });

        if (response.status === 401) {
          const refreshed = await this.client._refreshSession();
          if (refreshed) {
            response = await fetch(this.client.url + "/auth/v1/user", {
              headers: authHeaders(this.client.key, this.client._accessToken())
            });
          }
        }

        const data = await response.json().catch(() => null);
        if (!response.ok) {
          return { data: { user: null }, error: { message: data?.message || "Unable to get user." } };
        }
        return { data: { user: data }, error: null };
      } catch (error) {
        return { data: { user: null }, error: { message: error.message || "Unable to connect to Supabase." } };
      }
    }

    async signOut() {
      const token = this.client._accessToken();
      try {
        if (token) {
          await fetch(this.client.url + "/auth/v1/logout", {
            method: "POST",
            headers: authHeaders(this.client.key, token)
          });
        }
      } catch (_) {}
      localStorage.removeItem(this.client.sessionKey);
      return { error: null };
    }
  }

  class StorageBucket {
    constructor(client, bucket) { this.client = client; this.bucket = bucket; }

    async upload(path, file, options = {}) {
      try {
        const token = this.client._accessToken();
        const response = await fetch(
          this.client.url + "/storage/v1/object/" + encodeURIComponent(this.bucket) + "/" + path,
          {
            method: "POST",
            headers: authHeaders(this.client.key, token, {
              "Content-Type": options.contentType || file.type || "application/octet-stream",
              "Cache-Control": options.cacheControl || "3600",
              "x-upsert": String(Boolean(options.upsert))
            }),
            body: file
          }
        );
        const data = await response.json().catch(() => ({}));
        return response.ok
          ? { data: { path }, error: null }
          : { data: null, error: { message: data?.message || data?.error || "Storage upload failed." } };
      } catch (error) {
        return { data: null, error: { message: error.message || "Storage upload failed." } };
      }
    }

    getPublicUrl(path) {
      return {
        data: {
          publicUrl: this.client.url + "/storage/v1/object/public/" +
            encodeURIComponent(this.bucket) + "/" + path
        }
      };
    }

    async remove(paths) {
      try {
        const token = this.client._accessToken();
        const response = await fetch(
          this.client.url + "/storage/v1/object/" + encodeURIComponent(this.bucket),
          {
            method: "DELETE",
            headers: authHeaders(this.client.key, token),
            body: JSON.stringify({ prefixes: paths })
          }
        );
        const data = await response.json().catch(() => null);
        return response.ok
          ? { data, error: null }
          : { data: null, error: { message: data?.message || "Storage deletion failed." } };
      } catch (error) {
        return { data: null, error: { message: error.message || "Storage deletion failed." } };
      }
    }
  }

  class StorageClient {
    constructor(client) { this.client = client; }
    from(bucket) { return new StorageBucket(this.client, bucket); }
  }

  class SupabaseClient {
    constructor(url, key) {
      this.url = String(url).replace(/\/+$/, "");
      this.key = key;
      this.sessionKey = "namu_supabase_session";
      this.auth = new AuthClient(this);
      this.storage = new StorageClient(this);
    }

    from(table) { return new QueryBuilder(this, table, "public"); }
    schema(name) { return { from: table => new QueryBuilder(this, table, name) }; }

    _accessToken() {
      try {
        const session = JSON.parse(localStorage.getItem(this.sessionKey) || "null");
        return session?.access_token || null;
      } catch (_) { return null; }
    }

    _saveSession(session) {
      localStorage.setItem(this.sessionKey, JSON.stringify(session));
    }

    async _refreshSession() {
      try {
        const session = JSON.parse(localStorage.getItem(this.sessionKey) || "null");
        if (!session?.refresh_token) return false;

        const response = await fetch(
          this.url + "/auth/v1/token?grant_type=refresh_token",
          {
            method: "POST",
            headers: authHeaders(this.key),
            body: JSON.stringify({ refresh_token: session.refresh_token })
          }
        );
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.access_token) return false;
        this._saveSession(data);
        return true;
      } catch (_) {
        return false;
      }
    }

    async rpc(functionName, args = {}) {
      try {
        const response = await fetch(
          this.url + "/rest/v1/rpc/" + encodeURIComponent(functionName),
          {
            method: "POST",
            headers: authHeaders(this.key, this._accessToken()),
            body: JSON.stringify(args)
          }
        );
        const text = await response.text();
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (_) {}
        return response.ok
          ? { data, error: null }
          : { data: null, error: { message: data?.message || text || "RPC failed." } };
      } catch (error) {
        return { data: null, error: { message: error.message || "RPC failed." } };
      }
    }
  }

  window.supabase = {
    createClient: (url, key) => new SupabaseClient(url, key)
  };
})();
