import { useEffect, useState } from 'react'

/** Parent and notes for one slide or page version. Saving notes does not change the displayed artwork. */
export function RevisionLine({
  kind,
  id,
  siblings
}: {
  kind: 'slide' | 'page_version'
  id: string
  siblings: { id: string; label: string }[]
}) {
  const [parentId, setParentId] = useState('')
  const [notes, setNotes] = useState('')
  useEffect(() => {
    let cancel = false
    void window.api.invoke('ann:readLineage', kind, id).then((line) => {
      if (cancel) return
      setParentId(line.parentId ?? '')
      setNotes(line.notes)
    })
    return () => {
      cancel = true
    }
  }, [kind, id])
  const save = (parent: string, text: string) => {
    void window.api.invoke('ann:lineage', kind, id, parent || null, text)
  }
  return (
    <>
      <select
        aria-label="Parent version"
        value={parentId}
        onChange={(event) => {
          setParentId(event.target.value)
          save(event.target.value, notes)
        }}
      >
        <option value="">No parent</option>
        {siblings
          .filter((item) => item.id !== id)
          .map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
      </select>
      <input
        aria-label="Revision notes"
        className="w-28 bg-white/10 px-1 text-xs"
        placeholder="Revision notes"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        onBlur={() => save(parentId, notes)}
      />
    </>
  )
}
