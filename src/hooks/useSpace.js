import { useEffect, useState } from "react";
import { listenUserDoc } from "../services/auth";
import { listenToSpace, otherMembers } from "../services/space";

/**
 * Resolves the authenticated user's current Space from their live user
 * profile. Only subscribes to /spaces/{spaceId} when spaceId changes so
 * unrelated profile updates do not tear down the Space listener.
 */
export function useSpace(uid) {
  const [spaceId, setSpaceId] = useState(undefined); // undefined = loading, null = none
  const [space, setSpace] = useState(undefined); // undefined = loading, null = none/unavailable
  const [spaceError, setSpaceError] = useState(null);

  useEffect(() => {
    if (!uid) {
      setSpaceId(null);
      setSpace(null);
      setSpaceError(null);
      return undefined;
    }

    let unsubscribeSpace = null;
    let activeSpaceId = undefined;

    const unsubscribeUser = listenUserDoc(
      uid,
      (profile) => {
        const nextSpaceId = profile?.spaceId || null;

        if (nextSpaceId === activeSpaceId) {
          return;
        }

        activeSpaceId = nextSpaceId;
        setSpaceId(nextSpaceId);
        setSpaceError(null);

        if (unsubscribeSpace) {
          unsubscribeSpace();
          unsubscribeSpace = null;
        }

        if (!nextSpaceId) {
          setSpace(null);
          return;
        }

        setSpace(undefined);

        unsubscribeSpace = listenToSpace(
          nextSpaceId,
          (nextSpace) => {
            if (activeSpaceId !== nextSpaceId) return;
            setSpace(nextSpace);
            setSpaceError(
              nextSpace
                ? null
                : {
                    code: "not-found",
                    message:
                      "Your active Space could not be found. You can disconnect below and reconnect or join another Space.",
                  }
            );
          },
          (error) => {
            if (activeSpaceId !== nextSpaceId) return;
            setSpace(null);
            setSpaceError({
              code: error?.code || "unknown",
              message:
                error?.code === "permission-denied"
                  ? "Your account does not currently have access to this Space (missing from memberUids or Space unavailable)."
                  : error?.message || "Could not load your active Space.",
            });
          }
        );
      },
      (error) => {
        setSpaceId(null);
        setSpace(null);
        setSpaceError({
          code: error?.code || "unknown",
          message: error?.message || "Could not load your user profile.",
        });
      }
    );

    return () => {
      if (unsubscribeSpace) unsubscribeSpace();
      unsubscribeUser?.();
    };
  }, [uid]);

  const partner = space ? otherMembers(space, uid)[0] || null : null;

  return {
    spaceId,
    space: space || null,
    partner,
    loading: spaceId === undefined || (Boolean(spaceId) && space === undefined),
    error: spaceError,
  };
}
