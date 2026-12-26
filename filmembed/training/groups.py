"""Named groups for the equation builder, listed by exact MovieLens title so
nothing is matched by accident. Genre groups are added by 08_export.py."""

GROUPS = {
    "ghibli": ("Studio Ghibli films", [
        "Nausicaä of the Valley of the Wind (Kaze no tani no Naushika) (1984)",
        "Laputa: Castle in the Sky (Tenkû no shiro Rapyuta) (1986)",
        "Grave of the Fireflies (Hotaru no haka) (1988)", "My Neighbor Totoro (Tonari no Totoro) (1988)",
        "Kiki's Delivery Service (Majo no takkyûbin) (1989)", "Porco Rosso (Crimson Pig) (Kurenai no buta) (1992)",
        "Whisper of the Heart (Mimi wo sumaseba) (1995)", "Princess Mononoke (Mononoke-hime) (1997)",
        "Spirited Away (Sen to Chihiro no kamikakushi) (2001)", "Howl's Moving Castle (Hauru no ugoku shiro) (2004)",
        "Ponyo (Gake no ue no Ponyo) (2008)", "Wind Rises, The (Kaze tachinu) (2013)"]),
    "pixar": ("Pixar films", [
        "Toy Story (1995)", "Bug's Life, A (1998)", "Toy Story 2 (1999)", "Monsters, Inc. (2001)",
        "Finding Nemo (2003)", "Incredibles, The (2004)", "Cars (2006)", "Ratatouille (2007)", "WALL·E (2008)",
        "Up (2009)", "Toy Story 3 (2010)", "Brave (2012)", "Inside Out (2015)", "Coco (2017)"]),
    "bond": ("Sean Connery's Bond films", [
        "Dr. No (1962)", "From Russia with Love (1963)", "Goldfinger (1964)", "Thunderball (1965)",
        "You Only Live Twice (1967)", "Diamonds Are Forever (1971)"]),
    "craig": ("Daniel Craig's Bond films", [
        "Casino Royale (2006)", "Quantum of Solace (2008)", "Skyfall (2012)", "Spectre (2015)"]),
    "starwars": ("Original Star Wars trilogy", [
        "Star Wars: Episode IV - A New Hope (1977)", "Star Wars: Episode V - The Empire Strikes Back (1980)",
        "Star Wars: Episode VI - Return of the Jedi (1983)"]),
    "lotr": ("Lord of the Rings films", [
        "Lord of the Rings: The Fellowship of the Ring, The (2001)", "Lord of the Rings: The Two Towers, The (2002)",
        "Lord of the Rings: The Return of the King, The (2003)"]),
}
