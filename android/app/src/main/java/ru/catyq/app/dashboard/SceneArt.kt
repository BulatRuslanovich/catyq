package ru.catyq.app

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource

private val mangaScenes =
    intArrayOf(
        R.drawable.m0,
        R.drawable.m1,
        R.drawable.m2,
        R.drawable.m3,
        R.drawable.m4,
        R.drawable.m5,
        R.drawable.m6,
        R.drawable.m7,
    )

// Each mood has four seasons, with morning, daytime, evening and night in each row.
private val classicScenes =
    arrayOf(
        intArrayOf(
            R.drawable.c000,
            R.drawable.c001,
            R.drawable.c002,
            R.drawable.c003,
            R.drawable.c010,
            R.drawable.c011,
            R.drawable.c012,
            R.drawable.c013,
            R.drawable.c020,
            R.drawable.c021,
            R.drawable.c022,
            R.drawable.c023,
            R.drawable.c030,
            R.drawable.c031,
            R.drawable.c032,
            R.drawable.c033,
        ),
        intArrayOf(
            R.drawable.c100,
            R.drawable.c101,
            R.drawable.c102,
            R.drawable.c103,
            R.drawable.c110,
            R.drawable.c111,
            R.drawable.c112,
            R.drawable.c113,
            R.drawable.c120,
            R.drawable.c121,
            R.drawable.c122,
            R.drawable.c123,
            R.drawable.c130,
            R.drawable.c131,
            R.drawable.c132,
            R.drawable.c133,
        ),
        intArrayOf(
            R.drawable.c200,
            R.drawable.c201,
            R.drawable.c202,
            R.drawable.c203,
            R.drawable.c210,
            R.drawable.c211,
            R.drawable.c212,
            R.drawable.c213,
            R.drawable.c220,
            R.drawable.c221,
            R.drawable.c222,
            R.drawable.c223,
            R.drawable.c230,
            R.drawable.c231,
            R.drawable.c232,
            R.drawable.c233,
        ),
        intArrayOf(
            R.drawable.c300,
            R.drawable.c301,
            R.drawable.c302,
            R.drawable.c303,
            R.drawable.c310,
            R.drawable.c311,
            R.drawable.c312,
            R.drawable.c313,
            R.drawable.c320,
            R.drawable.c321,
            R.drawable.c322,
            R.drawable.c323,
            R.drawable.c330,
            R.drawable.c331,
            R.drawable.c332,
            R.drawable.c333,
        ),
        intArrayOf(
            R.drawable.c400,
            R.drawable.c401,
            R.drawable.c402,
            R.drawable.c403,
            R.drawable.c410,
            R.drawable.c411,
            R.drawable.c412,
            R.drawable.c413,
            R.drawable.c420,
            R.drawable.c421,
            R.drawable.c422,
            R.drawable.c423,
            R.drawable.c430,
            R.drawable.c431,
            R.drawable.c432,
            R.drawable.c433,
        ),
        intArrayOf(
            R.drawable.c500,
            R.drawable.c501,
            R.drawable.c502,
            R.drawable.c503,
            R.drawable.c510,
            R.drawable.c511,
            R.drawable.c512,
            R.drawable.c513,
            R.drawable.c520,
            R.drawable.c521,
            R.drawable.c522,
            R.drawable.c523,
            R.drawable.c530,
            R.drawable.c531,
            R.drawable.c532,
            R.drawable.c533,
        ),
        intArrayOf(
            R.drawable.c600,
            R.drawable.c601,
            R.drawable.c602,
            R.drawable.c603,
            R.drawable.c610,
            R.drawable.c611,
            R.drawable.c612,
            R.drawable.c613,
            R.drawable.c620,
            R.drawable.c621,
            R.drawable.c622,
            R.drawable.c623,
            R.drawable.c630,
            R.drawable.c631,
            R.drawable.c632,
            R.drawable.c633,
        ),
        intArrayOf(
            R.drawable.c700,
            R.drawable.c701,
            R.drawable.c702,
            R.drawable.c703,
            R.drawable.c710,
            R.drawable.c711,
            R.drawable.c712,
            R.drawable.c713,
            R.drawable.c720,
            R.drawable.c721,
            R.drawable.c722,
            R.drawable.c723,
            R.drawable.c730,
            R.drawable.c731,
            R.drawable.c732,
            R.drawable.c733,
        ),
    )

@DrawableRes
internal fun sceneDrawable(manga: Boolean, mood: Int, season: Int, time: Int): Int =
    if (manga) mangaScenes[mood] else classicScenes[mood][season * 4 + time]

@Composable
internal fun Pic(@DrawableRes resource: Int, desc: String?, modifier: Modifier) {
    // Keep the face visible in wide banners. Square gallery cells show the whole scene.
    val focus =
        when (resource) {
            R.drawable.m0 -> BiasAlignment(-.2f, -.5f)
            R.drawable.m1,
            R.drawable.m2 -> BiasAlignment(.3f, -.76f)
            R.drawable.m3 -> BiasAlignment(-.3f, -.76f)
            R.drawable.m4 -> BiasAlignment(.4f, -.1f)
            R.drawable.m5 -> BiasAlignment(0f, -.9f)
            else -> Alignment.Center
        }
    Image(
        painterResource(resource),
        desc,
        modifier,
        alignment = focus,
        contentScale = ContentScale.Crop,
    )
}
