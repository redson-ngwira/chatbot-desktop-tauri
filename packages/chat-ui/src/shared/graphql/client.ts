import { parse, print, visit, type DocumentNode } from 'graphql';
import { clientFetch, hasServerFeature } from '../lib/client';
import { GraphQLClient, ClientError } from 'graphql-request';
import type { RequestOptions, Variables } from 'graphql-request';
import { APIError } from '../lib/api';

const endpoint = new URL('/api/graphql', globalThis.location?.origin ?? 'http://localhost').href;
const client = new GraphQLClient(endpoint, { credentials: 'same-origin', fetch: clientFetch });
export async function execute<T, V extends Variables>(options: RequestOptions<V, T>): Promise<T> {
  try {
    // Additive response fields must not break a website deployed before its API.
    let request = options;
    if (!hasServerFeature('response-work')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      request = {
        ...request,
        document: print(
          visit(parsed, {
            Field(node) {
              if (node.name.value === 'work') return null;
            },
          }),
        ),
      };
    }
    if (!hasServerFeature('model-discovery')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      request = {
        ...request,
        document: print(
          visit(parsed, {
            Field(node) {
              if (node.name.value !== 'modelCatalog' || !node.selectionSet) return;
              return {
                ...node,
                selectionSet: {
                  ...node.selectionSet,
                  selections: node.selectionSet.selections.filter(
                    (field) =>
                      field.kind !== 'Field' ||
                      !['discoveryState', 'discovered'].includes(field.name.value),
                  ),
                },
              };
            },
          }),
        ),
      };
    }
    if (!hasServerFeature('model-catalog')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      request = {
        ...request,
        document: print(
          visit(parsed, {
            Field(node) {
              if (node.name.value !== 'modelCatalog' || !node.selectionSet) return;
              return {
                ...node,
                selectionSet: {
                  ...node.selectionSet,
                  selections: node.selectionSet.selections.filter(
                    (field) =>
                      field.kind !== 'Field' ||
                      ![
                        'providerLabel',
                        'description',
                        'contextWindow',
                        'maxOutputTokens',
                        'unavailableReason',
                      ].includes(field.name.value),
                  ),
                },
              };
            },
          }),
        ),
      };
    }
    if (!hasServerFeature('response-images')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      const compatible = visit(parsed, {
        FragmentDefinition(node) {
          if (node.name.value !== 'MetaFields') return;
          return {
            ...node,
            selectionSet: {
              ...node.selectionSet,
              selections: node.selectionSet.selections.filter(
                (field) =>
                  field.kind !== 'Field' ||
                  !['images', 'fallbackFrom', 'routeAttempts'].includes(field.name.value),
              ),
            },
          };
        },
      });
      request = { ...request, document: print(compatible) };
    }
    if (!hasServerFeature('skill-runtime')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      const compatible = visit(parsed, {
        Field(node) {
          if (['automatic', 'resourceCount', 'resources'].includes(node.name.value)) return null;
        },
      });
      const variables: Record<string, unknown> = { ...request.variables };
      if (variables.input && typeof variables.input === 'object') {
        const {
          automatic: _automatic,
          resources: _resources,
          ...input
        } = variables.input as Record<string, unknown>;
        variables.input = input;
      }
      request = { ...request, document: print(compatible), variables: variables as V };
    }
    if (!hasServerFeature('image-batches')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      request = {
        ...request,
        document: print(
          visit(parsed, {
            Field(node) {
              if (node.name.value === 'maxImages') return null;
            },
          }),
        ),
      };
    }
    if (!hasServerFeature('image-lifecycle')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      request = {
        ...request,
        document: print(
          visit(parsed, {
            Field(node) {
              if (node.name.value === 'imageGeneration') return null;
            },
          }),
        ),
      };
    }
    if (!hasServerFeature('plugins')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      request = {
        ...request,
        document: print(
          visit(parsed, {
            Field(node) {
              if (['pluginIds', 'pluginsPaused'].includes(node.name.value)) return null;
            },
          }),
        ),
      };
    }
    if (!hasServerFeature('plugin-creator')) {
      const document = request.document;
      const parsed =
        typeof document === 'object' && 'kind' in document && document.kind === 'Document'
          ? (document as DocumentNode)
          : parse(String(document));
      request = {
        ...request,
        document: print(
          visit(parsed, {
            Field(node) {
              if (node.name.value === 'pluginDraft') return null;
            },
          }),
        ),
      };
    }
    return await client.request<T, V>(request);
  } catch (error) {
    if (error instanceof ClientError) {
      const problem = error.response.errors?.[0];
      const status = problem?.extensions?.status;
      throw new APIError(
        problem?.message || 'The request failed. Please try again.',
        typeof status === 'number'
          ? status
          : error.response.status === 200
            ? 400
            : error.response.status,
      );
    }
    throw error;
  }
}
