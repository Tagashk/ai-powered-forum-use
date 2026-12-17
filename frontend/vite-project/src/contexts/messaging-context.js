import { createContext, useContext } from "react";

export const MessagingContext = createContext({
  unreadCount: 0,
  refreshUnread: () => {},
});
export const useMessaging = () => useContext(MessagingContext);
