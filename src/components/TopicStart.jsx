import { useState } from 'react'
import { saveDraftTopic } from '../lib/draftTopic'

// Topic box on the public pages. The topic is kept in this browser and is
// already filled in when the student reaches project setup.
export default function TopicStart({ id = 'topic-start' }) {
  const [topic, setTopic] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    saveDraftTopic(topic)
    window.location.assign('/signup')
  }

  return (
    <form className="lp-ask" onSubmit={handleSubmit}>
      <label htmlFor={id}>Your topic, even if it is rough</label>
      <div className="lp-ask__row">
        <input id={id} type="text" maxLength={300} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Mobile money and savings among market traders" />
        <button type="submit" className="fy-btn fy-btn--blue fy-btn--large">Check it free</button>
      </div>
    </form>
  )
}
