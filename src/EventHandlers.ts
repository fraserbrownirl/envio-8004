import {
  IdentityRegistry,
  ReputationRegistry,
  ValidationRegistry,
} from "generated";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

// Helper to create chain-namespaced IDs (prevents collisions in multichain)
function getAgentId(chainId: number, agentId: bigint): string {
  return `${chainId}:${agentId}`;
}

// ============================================================================
// IDENTITY REGISTRY HANDLERS
// ============================================================================

IdentityRegistry.Registered.handler(async ({ event, context }) => {
  const id = getAgentId(event.chainId, event.params.agentId);

  // Create new agent entity
  context.Agent.set({
    id,
    agentId: event.params.agentId,
    chainId: BigInt(event.chainId),
    owner: event.params.owner,
    agentURI: event.params.agentURI || undefined,
    agentWallet: event.params.owner, // Default to owner
    createdAt: BigInt(event.block.timestamp),
    createdAtBlock: BigInt(event.block.number),
    updatedAt: BigInt(event.block.timestamp),
    totalFeedback: 0n,
    totalValidations: 0n,
    name: undefined,
    description: undefined,
    active: undefined,
  });

  // Update global stats
  const stats = await context.GlobalStats.get("global");
  context.GlobalStats.set({
    id: "global",
    totalAgents: (stats?.totalAgents ?? 0n) + 1n,
    totalFeedback: stats?.totalFeedback ?? 0n,
    totalValidations: stats?.totalValidations ?? 0n,
    lastUpdated: BigInt(event.block.timestamp),
  });
});

IdentityRegistry.Transfer.handler(async ({ event, context }) => {
  // Skip mints (handled by Registered event)
  if (event.params.from === ZERO_ADDRESS) return;

  const id = getAgentId(event.chainId, event.params.tokenId);
  const agent = await context.Agent.get(id);

  if (agent) {
    context.Agent.set({
      ...agent,
      owner: event.params.to,
      agentWallet: ZERO_ADDRESS, // Reset wallet on transfer per spec
      updatedAt: BigInt(event.block.timestamp),
    });
  }
});

IdentityRegistry.MetadataSet.handler(async ({ event, context }) => {
  const agentId = getAgentId(event.chainId, event.params.agentId);
  const metadataId = `${agentId}:${event.params.metadataKey}`;

  context.AgentMetadata.set({
    id: metadataId,
    agent_id: agentId,
    key: event.params.metadataKey,
    value: event.params.metadataValue, // bytes as hex string
    updatedAt: BigInt(event.block.timestamp),
  });

  // Update agent timestamp
  const agent = await context.Agent.get(agentId);
  if (agent) {
    context.Agent.set({
      ...agent,
      updatedAt: BigInt(event.block.timestamp),
    });
  }
});

IdentityRegistry.URIUpdated.handler(async ({ event, context }) => {
  const id = getAgentId(event.chainId, event.params.agentId);
  const agent = await context.Agent.get(id);

  if (agent) {
    context.Agent.set({
      ...agent,
      agentURI: event.params.newURI,
      updatedAt: BigInt(event.block.timestamp),
    });
  }
});

IdentityRegistry.AgentWalletSet.handler(async ({ event, context }) => {
  const id = getAgentId(event.chainId, event.params.agentId);
  const agent = await context.Agent.get(id);

  if (agent) {
    context.Agent.set({
      ...agent,
      agentWallet: event.params.newWallet,
      updatedAt: BigInt(event.block.timestamp),
    });
  }
});

// ============================================================================
// REPUTATION REGISTRY HANDLERS
// ============================================================================

ReputationRegistry.NewFeedback.handler(async ({ event, context }) => {
  const agentId = getAgentId(event.chainId, event.params.agentId);
  const feedbackId = `${agentId}:${event.params.clientAddress}:${event.params.feedbackIndex}`;

  context.Feedback.set({
    id: feedbackId,
    agent_id: agentId,
    agentId: event.params.agentId,
    chainId: BigInt(event.chainId),
    clientAddress: event.params.clientAddress,
    feedbackIndex: event.params.feedbackIndex,
    score: event.params.score,
    tag1: event.params.tag1 || undefined,
    tag2: event.params.tag2 || undefined,
    endpoint: event.params.endpoint || undefined,
    feedbackURI: event.params.feedbackURI || undefined,
    feedbackHash: event.params.feedbackHash,
    isRevoked: false,
    createdAt: BigInt(event.block.timestamp),
    createdAtBlock: BigInt(event.block.number),
  });

  // Update agent feedback count
  const agent = await context.Agent.get(agentId);
  if (agent) {
    context.Agent.set({
      ...agent,
      totalFeedback: agent.totalFeedback + 1n,
      updatedAt: BigInt(event.block.timestamp),
    });
  }

  // Update global stats
  const stats = await context.GlobalStats.get("global");
  if (stats) {
    context.GlobalStats.set({
      ...stats,
      totalFeedback: stats.totalFeedback + 1n,
      lastUpdated: BigInt(event.block.timestamp),
    });
  }
});

ReputationRegistry.FeedbackRevoked.handler(async ({ event, context }) => {
  const agentId = getAgentId(event.chainId, event.params.agentId);
  const feedbackId = `${agentId}:${event.params.clientAddress}:${event.params.feedbackIndex}`;

  const feedback = await context.Feedback.get(feedbackId);
  if (feedback) {
    context.Feedback.set({
      ...feedback,
      isRevoked: true,
    });
  }
});

ReputationRegistry.ResponseAppended.handler(async ({ event, context }) => {
  const agentId = getAgentId(event.chainId, event.params.agentId);
  const feedbackId = `${agentId}:${event.params.clientAddress}:${event.params.feedbackIndex}`;

  // Create unique response ID using responder and timestamp
  const responseId = `${feedbackId}:${event.params.responder}:${event.block.timestamp}`;

  context.FeedbackResponse.set({
    id: responseId,
    feedback_id: feedbackId,
    responder: event.params.responder,
    responseURI: event.params.responseURI || undefined,
    responseHash: event.params.responseHash,
    createdAt: BigInt(event.block.timestamp),
  });
});

// ============================================================================
// VALIDATION REGISTRY HANDLERS
// ============================================================================

ValidationRegistry.ValidationRequest.handler(async ({ event, context }) => {
  const agentId = getAgentId(event.chainId, event.params.agentId);
  const requestId = event.params.requestHash;

  context.ValidationRequest.set({
    id: requestId,
    agent_id: agentId,
    agentId: event.params.agentId,
    chainId: BigInt(event.chainId),
    validatorAddress: event.params.validatorAddress,
    requestURI: event.params.requestURI,
    requestHash: event.params.requestHash,
    createdAt: BigInt(event.block.timestamp),
    createdAtBlock: BigInt(event.block.number),
  });

  // Update agent validation count
  const agent = await context.Agent.get(agentId);
  if (agent) {
    context.Agent.set({
      ...agent,
      totalValidations: agent.totalValidations + 1n,
      updatedAt: BigInt(event.block.timestamp),
    });
  }

  // Update global stats
  const stats = await context.GlobalStats.get("global");
  if (stats) {
    context.GlobalStats.set({
      ...stats,
      totalValidations: stats.totalValidations + 1n,
      lastUpdated: BigInt(event.block.timestamp),
    });
  }
});

ValidationRegistry.ValidationResponse.handler(async ({ event, context }) => {
  const requestId = event.params.requestHash;

  context.ValidationResponse.set({
    id: requestId,
    request_id: requestId,
    validatorAddress: event.params.validatorAddress,
    response: event.params.response,
    responseURI: event.params.responseURI || undefined,
    responseHash: event.params.responseHash,
    tag: event.params.tag || undefined,
    createdAt: BigInt(event.block.timestamp),
    updatedAt: BigInt(event.block.timestamp),
  });
});
