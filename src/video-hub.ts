/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { z } from 'zod';
import type { LiveInput, Program } from './model.js';

const publishSchema = z.object({ type: z.literal('publish'), id: z.string().uuid(), name: z.string().trim().min(1).max(80) });
const relaySchema = z.object({
  type: z.literal('signal'), peer: z.string().uuid(),
  data: z.discriminatedUnion('kind', [
    z.object({ kind: z.enum(['offer', 'answer']), sdp: z.string().max(60000) }),
    z.object({ kind: z.literal('ice'), candidate: z.object({
      candidate: z.string().max(8192), sdpMid: z.string().max(128).nullish(),
      sdpMLineIndex: z.number().int().min(0).max(20).nullish(), usernameFragment: z.string().max(256).nullish()
    }) })
  ])
});
type Publisher = LiveInput & { socket: WebSocket };
type Receiver = { socket: WebSocket; program: Program; publisher?: Publisher; peer?: string };
type Connection = { alive: boolean; authorize: () => boolean };

export function videoHub(route: (program: Program) => string | null | undefined, changed: () => void) {
  const connections = new Map<WebSocket, Connection>();
  const publishers = new Map<string, Publisher>();
  const receivers = new Set<Receiver>();
  const peers = new Map<string, Receiver>();

  function send(socket: WebSocket, value: unknown) {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 512 * 1024) { socket.terminate(); return; }
    socket.send(JSON.stringify(value));
  }

  function unpair(receiver: Receiver) {
    if (!receiver.publisher || !receiver.peer) return;
    const { peer, publisher } = receiver;
    peers.delete(peer);
    receiver.peer = undefined;
    receiver.publisher = undefined;
    send(receiver.socket, { type: 'stop', peer });
    send(publisher.socket, { type: 'stop', peer });
  }

  function refresh() {
    for (const receiver of receivers) {
      const key = route(receiver.program);
      const next = key ? publishers.get(key) : undefined;
      if (next === receiver.publisher) continue;
      unpair(receiver);
      if (!next || !connections.get(receiver.socket)?.authorize() || !connections.get(next.socket)?.authorize()) continue;
      const peer = randomUUID();
      receiver.publisher = next;
      receiver.peer = peer;
      peers.set(peer, receiver);
      send(receiver.socket, { type: 'open', peer, source: { id: next.id, name: next.name } });
      send(next.socket, { type: 'open', peer });
    }
  }

  function connect(socket: WebSocket, endpoint: 'input' | Program, authorize: () => boolean) {
    if (connections.size >= 24) { socket.close(1008, 'Live video connection limit reached'); return; }
    const connection = { alive: true, authorize };
    connections.set(socket, connection);
    let publisher: Publisher | undefined;
    const receiver = endpoint === 'input' ? undefined : { socket, program: endpoint };
    if (receiver) {
      receivers.add(receiver);
      refresh();
    }
    socket.on('pong', () => { connection.alive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      connections.delete(socket);
      if (receiver) { unpair(receiver); receivers.delete(receiver); }
      if (publisher) {
        publishers.delete(publisher.id);
        refresh();
        changed();
      }
    });
    socket.on('message', raw => {
      if (!authorize()) { socket.close(4001, 'Sign-in required'); return; }
      let value: unknown;
      try { value = JSON.parse(raw.toString()); } catch { return; }
      if (endpoint === 'input' && !publisher) {
        const parsed = publishSchema.safeParse(value);
        if (!parsed.success || publishers.size >= 8 || publishers.has(parsed.data.id)) {
          socket.close(1008, 'Video input unavailable'); return;
        }
        publisher = { ...parsed.data, socket };
        publishers.set(publisher.id, publisher);
        send(socket, { type: 'ready' });
        refresh();
        changed();
        return;
      }
      const parsed = relaySchema.safeParse(value);
      if (!parsed.success) return;
      const message = parsed.data;
      const pair = peers.get(message.peer);
      if (!pair?.publisher) return;
      const target = publisher && pair.publisher === publisher && message.data.kind !== 'answer' ? pair.socket
        : receiver === pair && message.data.kind !== 'offer' ? pair.publisher.socket : undefined;
      if (target && connections.get(target)?.authorize()) send(target, message);
    });
  }

  function revoke() {
    for (const [socket, connection] of connections) {
      if (!connection.authorize()) socket.close(4001, 'Sign-in required');
    }
  }
  return {
    connect, refresh, revoke,
    inputs: () => [...publishers.values()].map(({ id, name }) => ({ id, name })),
    heartbeat() {
      revoke();
      for (const [socket, connection] of connections) {
        if (!connection.alive) socket.terminate();
        else { connection.alive = false; socket.ping(); }
      }
    },
    stop() { for (const socket of connections.keys()) socket.terminate(); }
  };
}
