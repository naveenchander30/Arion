import { describe, expect, it } from 'vitest'
import { markCounts } from '../components/SongMarks'

describe('Song marks', () => {
  it('draws one mark per song while they fit', () => {
    expect(markCounts([12, 4])).toEqual({ songsPerMark: 1, marks: [12, 4] })
    expect(markCounts([96, 4])).toEqual({ songsPerMark: 1, marks: [96, 4] })
  })

  it('groups songs in a long sync without losing the few that wait', () => {
    expect(markCounts([398, 1])).toEqual({ songsPerMark: 4, marks: [100, 1] })
  })

  it('draws nothing for an empty sync', () => {
    expect(markCounts([0, 0])).toEqual({ songsPerMark: 1, marks: [0, 0] })
  })
})
