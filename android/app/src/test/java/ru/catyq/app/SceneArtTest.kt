package ru.catyq.app

import org.junit.Assert.assertEquals
import org.junit.Test

class SceneArtTest {
    @Test
    fun eachGalleryCombinationUsesItsOriginalAsset() {
        val images = R.drawable::class.java
        for (mood in moods.indices) {
            for (season in 0..3) {
                for (time in 0..3) {
                    assertEquals(
                        images.getField("c$mood$season$time").getInt(null),
                        sceneDrawable(false, mood, season, time),
                    )
                    assertEquals(
                        images.getField("m$mood").getInt(null),
                        sceneDrawable(true, mood, season, time),
                    )
                }
            }
        }
    }
}
