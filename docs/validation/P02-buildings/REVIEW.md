# Picture houses: visual review

**Human checkpoint: accepted.** The reviewer said, "P02 looks good to me. Continue with next experiment." No individual silhouette picks or fixture-level verdicts were supplied. The detailed rubric below remains available; the general approval does not fill in any plate. The question is not whether two images differ pixel by pixel. It is whether the roof and arrangement of volumes make distinct buildings, and whether each looks like a cinema when approached from the pavement.

Start with the poster-hidden column. Every sheet contains plates 01–20 in the fixed input order, including repeats. To zoom and record individual picks without WebGL or a server, open `gallery/index.html` from a local copy. On GitHub, use the sheets and individual JPEGs below.

| Family | First: shapes only | Then: street level | Street plates requiring a full-size look |
|---|---|---|---|
| Art Deco | [20 silhouettes](gallery/sheets/art-deco-silhouette.jpg) | [20 cinemas](gallery/sheets/art-deco-street.jpg) | [01](gallery/street/art-deco-01.jpg), [10](gallery/street/art-deco-10.jpg), 13–20 |
| Futuristic | [20 silhouettes](gallery/sheets/futuristic-silhouette.jpg) | [20 cinemas](gallery/sheets/futuristic-street.jpg) | [01](gallery/street/futuristic-01.jpg), [02](gallery/street/futuristic-02.jpg), [12](gallery/street/futuristic-12.jpg), 13–20 |
| Gothic | [20 silhouettes](gallery/sheets/gothic-silhouette.jpg) | [20 cinemas](gallery/sheets/gothic-street.jpg) | [01](gallery/street/gothic-01.jpg), [02](gallery/street/gothic-02.jpg), 13–20 |
| Storybook cottage | [20 silhouettes](gallery/sheets/storybook-cottage-silhouette.jpg) | [20 cinemas](gallery/sheets/storybook-cottage-street.jpg) | [01](gallery/street/storybook-cottage-01.jpg), [05](gallery/street/storybook-cottage-05.jpg), 13–20 |
| Industrial | [20 silhouettes](gallery/sheets/industrial-silhouette.jpg) | [20 cinemas](gallery/sheets/industrial-street.jpg) | [01](gallery/street/industrial-01.jpg), [11](gallery/street/industrial-11.jpg), 13–20 |

1. **Shape.** For each family, name three nominal plates (01–16) that stand apart with posters hidden. State what changes: where the building rises, where its wings sit, or how its roof breaks. Differences in poster, colour, detail count or absolute height alone are insufficient. Record rework if three do not stand apart.
2. **Identity.** Inspect the full-size [street plates](gallery/street/). Is the entrance obvious, the roof supported, the whole original poster visible, and the title readable or available in full outside the sign? Do the colours work with the art? Mark **pass/rework by fixture**, with a reason for rework. A plate not inspected stays unreviewed. Rows 13/14 share a title; 15 is long; 16 is non-ASCII; 17–20 exercise missing/stale/invalid data.
3. **Town.** Inspect the [fixed lineup](gallery/lineup.jpg). Are door and building sizes coherent? Do the facades identify cinemas, rather than five unrelated building types with posters pasted on? The paved strip tests common scale, not accessibility of a generated route.

The atlas stores marks only in the open tab. Its notes can be copied as a partial or completed review. A plain record such as `Family: shapes NN/NN/NN because ...; street pass ...; rework NN because ...` is sufficient. Use the [building rubric](../../design/BUILDING_DESIGN.md#visual-acceptance-rubric). A machine count or the agent's inspection in [RESULTS](RESULTS.md) cannot fill this gate.

![Five primary cinema studies together on fixed neighbouring plots](gallery/lineup.jpg)
