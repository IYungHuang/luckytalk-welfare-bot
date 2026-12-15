// 計票規則：改票、複選、以 interactionId 去重、只有發起人能結束。

import type { PollRow, Store } from './store'

export type VoteResult =
	| { status: 'recorded'; values: string[] }
	| { status: 'duplicate' }
	| { status: 'closed' }
	| { status: 'invalid' }

export type EndResult =
	| { status: 'ended' }
	| { status: 'duplicate' }
	| { status: 'alreadyClosed' }
	| { status: 'notCreator' }

export interface OptionTally {
	value: string
	label: string
	count: number
}

export class VoteService {
	constructor(private store: Store) {}

	/** 同一人重送＝改票（整組取代）。同一 interactionId 只算一次 */
	castVote(poll: PollRow, uid: string, values: string[], interactionId: string): VoteResult {
		const allowed = new Set(this.store.options(poll.id).map((o) => o.value))
		const uniq = [...new Set(values)]
		if (
			uniq.length === 0 ||
			uniq.length !== values.length ||
			!uniq.every((v) => allowed.has(v)) ||
			(!poll.multi && uniq.length !== 1)
		) {
			return { status: 'invalid' }
		}
		return this.store.tx((): VoteResult => {
			if (!this.store.markProcessed(interactionId, poll.id)) return { status: 'duplicate' }
			if (this.store.getPoll(poll.id)?.closed) return { status: 'closed' }
			this.store.replaceVotes(poll.id, uid, uniq)
			return { status: 'recorded', values: uniq }
		})
	}

	endPoll(poll: PollRow, uid: string, interactionId: string): EndResult {
		return this.store.tx((): EndResult => {
			// 後端已用 allowedUids 擋非發起人（契約 §9.3 第 6 列），這裡再擋一次，不信任單一層
			if (uid !== poll.creatorUid) return { status: 'notCreator' }
			if (!this.store.markProcessed(interactionId, poll.id)) return { status: 'duplicate' }
			if (this.store.getPoll(poll.id)?.closed) return { status: 'alreadyClosed' }
			this.store.closePoll(poll.id)
			return { status: 'ended' }
		})
	}

	tally(pollId: number): { options: OptionTally[]; voters: number } {
		const counts = this.store.counts(pollId)
		return {
			options: this.store.options(pollId).map((o) => ({ ...o, count: counts.get(o.value) ?? 0 })),
			voters: this.store.voterCount(pollId),
		}
	}
}
