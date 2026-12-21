import { Parlay, Profile } from "@/lib/types";
import PickRow from "./PickRow";
import type { BadBeatControl } from "@/lib/bad-beats";


interface PickListProps {
    parlay: Parlay;
    profiles: Profile[];
    currentUserId: string | null;
    showResults: boolean;
    showPickForms: boolean;
    badBeat?: BadBeatControl;
}


export default function PickList({
    parlay,
    profiles,
    currentUserId,
    showResults,
    showPickForms,
    badBeat
}: PickListProps) {


    return (
        <div className="space-y-2">

            {profiles.map((profile) => {

                const pick = parlay.picks.find(
                    p => p.user_id === profile.id
                );


                return (
                    <PickRow
                        key={profile.id}
                        profile={profile}
                        pick={pick}
                        isCurrentUser={
                            profile.id === currentUserId
                        }
                        showResult={showResults}
                        showResultColor={parlay.status === "locked" || parlay.status === "complete"}
                        showPickForm={showPickForms}
                        badBeat={badBeat?.pickId === pick?.id ? badBeat : undefined}
                        parlayId={parlay.id}
                        gameTitle={parlay.title}
                    />
                );
            })}

        </div>
    );
}
