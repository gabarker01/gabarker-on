"""Time one skip-gram epoch before committing to long runs."""
from common import load_split, save_json
from models import skipgram, write_corpus

vecs, seconds = skipgram(write_corpus(load_split()["train"], "corpus"), epochs=1)
save_json("timing.json", {"one_epoch_seconds": seconds[0], "films": len(vecs), "workers": 4})
print(seconds)
