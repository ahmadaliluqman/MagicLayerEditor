export type ApiResult = {
  status: number
  body: Record<string, unknown>
}

export function isAiConfigured(): boolean
export function parseJsonBody(rawBody: unknown): Record<string, unknown>
export function handleAnalyze(payload: Record<string, unknown>): Promise<ApiResult>
export function handleLayout(payload: Record<string, unknown>): Promise<ApiResult>
export function handleFonts(payload: Record<string, unknown>): Promise<ApiResult>
export function handleSmartCrop(payload: Record<string, unknown>): Promise<ApiResult>
export function handleGenerateElement(payload: Record<string, unknown>): Promise<ApiResult>
