import { createRequire } from 'node:module'
import type { Server } from 'node:http'
import type { Express } from 'express'

// Supertest 7 ships JavaScript only. Describe the subset used by our integration tests.
export interface TestResponse {
  status: number
  headers: { 'set-cookie': string[]; 'cache-control': string }
  body: any
}
interface TestRequest extends PromiseLike<TestResponse> {
  send(body: object): this
  set(header: string, value: string): this
  expect(status: number, body?: unknown): this
}
interface Client {
  get(path: string): TestRequest
  post(path: string): TestRequest
  patch(path: string): TestRequest
  put(path: string): TestRequest
  delete(path: string): TestRequest
}
interface Agent extends Client {
  set(header: string, value: string): this
}
interface Supertest {
  (app: Server | Express): Client
  agent(app: Server | Express): Agent
}
const request: Supertest = createRequire(import.meta.url)('supertest')
export default request
