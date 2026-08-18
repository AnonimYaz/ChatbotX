import { receiveMessage } from "./incoming-message"
import { sendCanonicalFlowStep, sendCanonicalMessage } from "./outgoing-message"

export const messageHandlers = {
  receiveMessage,
  sendMessage: sendCanonicalMessage,
  sendFlowStep: sendCanonicalFlowStep,
}
